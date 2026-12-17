import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EventType } from '../../../src/run/events.ts';
import { applyEvent, replay, type RunStatus } from '../../../src/run/state.ts';
import { A, E, event, history, investigated, paths, pending, rejects, types } from './helpers.ts';

type Row = Partial<Record<EventType, RunStatus>>;
const cancel = { RUN_CANCELLED: 'CANCELLED' } as const;
const common = { ...cancel, RUN_FAILED: 'FAILED', RUN_BLOCKED: 'BLOCKED' } as const;
const active = { ...common, RUN_ESCALATED: 'ESCALATED' } as const;
const rows: Record<RunStatus, Row> = {
  QUEUED: { ...common, INVESTIGATION_STARTED: 'INVESTIGATING' },
  INVESTIGATING: { ...active, INVESTIGATION_COMPLETED: 'INVESTIGATING', NO_ISSUE_FOUND: 'CLEAN' },
  PLANNED: { ...active, IMPLEMENTATION_STARTED: 'IMPLEMENTING' },
  IMPLEMENTING: { ...active, IMPLEMENTATION_COMPLETED: 'IMPLEMENTING', IMPLEMENTATION_FAILED: 'IMPLEMENTING' },
  VERIFYING: { ...active, VERIFICATION_PASSED: 'AWAITING_REVIEW', VERIFICATION_FAILED: 'IMPLEMENTING' },
  AWAITING_REVIEW: { ...cancel, HUMAN_APPROVED: 'SUCCEEDED', HUMAN_REJECTED: 'REJECTED' },
  BLOCKED: { ...cancel, RUN_RESUMED: 'VERIFYING' },
  SUCCEEDED: {}, CLEAN: {}, ESCALATED: {}, FAILED: {}, REJECTED: {}, CANCELLED: {},
};
const fixtures: [RunStatus, EventType[], Row][] = (Object.keys(paths) as RunStatus[])
  .map(status => [status, paths[status], rows[status]]);
fixtures.push(['INVESTIGATING', investigated, { ...active, PLAN_CREATED: 'PLANNED' }],
  ['IMPLEMENTING', pending, { ...active, VERIFICATION_STARTED: 'VERIFYING' }],
  ['IMPLEMENTING', [...paths.IMPLEMENTING, 'IMPLEMENTATION_FAILED'], { ...active, IMPLEMENTATION_STARTED: 'IMPLEMENTING' }]);

for (const legal of [true, false]) {
  await test(legal ? 'every legal transition succeeds' : 'every illegal pair in 13 states × 18 events fails', () => {
    assert.equal(Object.keys(rows).length, 13);
    assert.equal(types.length, 18);
    for (const [status, path, row] of fixtures) {
      const state = replay(history(path));
      assert.equal(state.status, status);
      for (const type of types) {
        const target = row[type];
        if (legal !== (target !== undefined)) continue;
        const retry = type === 'IMPLEMENTATION_STARTED' && status === 'IMPLEMENTING';
        const input = event(type, path.length + 1, retry ? { attempt: 2 } : {});
        const next = () => applyEvent(state, input);
        if (!target) rejects(next, 'ILLEGAL_TRANSITION', input.sequence);
        else {
          const result = next();
          assert.equal(result.status, target, `${status} + ${type}`);
          assert.equal(result.lastSequence, input.sequence);
          assert.equal(result.terminal, !Object.keys(rows[target]).length);
          assert.deepEqual(result, replay([...history(path), input]));
        }
      }
    }
  });
}

await test('terminal states never accept any event', () => {
  for (const [status, path, row] of fixtures) {
    if (Object.keys(row).length) continue;
    const state = replay(history(path));
    assert.equal(state.status, status);
    assert.equal(state.terminal, true);
    for (const type of types) rejects(() => applyEvent(state, event(type, path.length + 1)), 'ILLEGAL_TRANSITION');
  }
});

await test('BLOCKED is resumable; FAILED is terminal with a distinct reason', () => {
  const blocked = replay(history(paths.BLOCKED));
  assert.equal(blocked.status, 'BLOCKED');
  assert.equal(blocked.terminal, false);
  assert.deepEqual(blocked.blocked, { from: 'VERIFYING', reasonCode: 'NO_AUTH' });
  assert.equal(applyEvent(blocked, event('RUN_RESUMED', 9)).status, 'VERIFYING');
  const failed = replay(history(paths.FAILED));
  assert.equal(failed.status, 'FAILED');
  assert.equal(failed.terminal, true);
  assert.equal(failed.terminalReasonCode, 'TEST_FAILURE');
  rejects(() => applyEvent(failed, event('RUN_RESUMED', 3)), 'ILLEGAL_TRANSITION');
});

await test('BLOCKED round-trip restores all context including in-flight step and candidate', () => {
  for (const [status, path, row] of fixtures) {
    if (!row.RUN_BLOCKED) continue;
    const before = replay(history(path));
    const after = replay(history([...path, 'RUN_BLOCKED', 'RUN_RESUMED']));
    assert.deepEqual(after, { ...before, lastSequence: path.length + 2, eventIds: after.eventIds });
    if (status === 'VERIFYING') {
      assert.deepEqual(after.inFlight, { step: 'verification', attempt: 1 });
      assert.deepEqual(after.candidate, { attempt: 1, sha: A });
      assert.equal(after.planDigest, E);
      assert.equal(after.investigationCompleted, true);
    }
  }
});
