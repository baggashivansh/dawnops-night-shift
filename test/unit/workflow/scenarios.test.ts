import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { EventType } from '../../../src/run/events.ts';
import { resumeBlocked } from '../../../src/workflow/review.ts';
import { resumeRun, startRun } from '../../../src/workflow/workflow.ts';
import { actor, bytes, candidate, effects, id, input, setup, started } from './helpers.ts';

const event = (type: EventType, suffix: string) => ({ type, eventId: `${id}:${suffix}` });
const investigating = [event('RUN_CREATED', 'created'), event('INVESTIGATION_STARTED', 'investigate:started')];
const planned = [...investigating, event('INVESTIGATION_COMPLETED', 'investigate:completed'), event('PLAN_CREATED', 'plan:created')];
const attempt = (n: string, pass: boolean) => [event('IMPLEMENTATION_STARTED', `implement:${n}:started`),
  event('IMPLEMENTATION_COMPLETED', `implement:${n}:completed`), event('VERIFICATION_STARTED', `verify:${n}:started`),
  pass ? event('VERIFICATION_PASSED', `verify:${n}:passed`) : event('VERIFICATION_FAILED', `verify:${n}:failed`)];
const implementing = [...planned, event('IMPLEMENTATION_STARTED', 'implement:1:started')];
const blocked = [...implementing, event('RUN_BLOCKED', 'terminal:RUN_BLOCKED:1')];
const failed = event('RUN_FAILED', 'terminal:RUN_FAILED');
const scenarios = [
  ['happy', 'AWAITING_REVIEW', null, [...planned, ...attempt('1', true)]],
  ['verify-fails-once', 'AWAITING_REVIEW', null, [...planned, ...attempt('1', false), ...attempt('2', true)]],
  ['attempts-exhausted', 'FAILED', 'ATTEMPTS_EXHAUSTED', [...planned, ...attempt('1', false), ...attempt('2', false), failed]],
  ['blocked-then-ok', 'BLOCKED', 'TOOL_UNAVAILABLE', blocked],
  ['stage-throws', 'BLOCKED', 'STAGE_ERROR', blocked],
  ['invalid-output', 'FAILED', 'STAGE_OUTPUT_INVALID', [...implementing, failed]],
  ['clean', 'CLEAN', null, [...investigating, event('NO_ISSUE_FOUND', 'investigate:clean')]],
  ['escalate', 'ESCALATED', 'NEEDS_HUMAN_TRIAGE', [...investigating, event('RUN_ESCALATED', 'terminal:RUN_ESCALATED')]],
] as const;
for (const [scenario, status, reason, expected] of scenarios) {
  await test(`stub ${scenario}: exact durable history`, async t => {
    const deps = await started(t, scenario);
    const { state, events } = await deps.ledger.read(id);
    assert.deepEqual(events.map(({ type, eventId }) => ({ type, eventId })), expected);
    assert.deepEqual(deps.result.state, state);
    assert.equal(deps.result.halted, true);
    assert.equal(state.status, status);
    assert.equal(state.terminalReasonCode, status === 'BLOCKED' ? null : reason);
    assert.equal(state.blocked?.reasonCode ?? null, status === 'BLOCKED' ? reason : null);
    assert.equal(state.decision, null);
    if (status === 'AWAITING_REVIEW') assert.equal(state.verified?.candidateSha, candidate(state.attemptsStarted));
    if (scenario === 'attempts-exhausted' || scenario === 'verify-fails-once') {
      assert.equal(state.attemptsStarted, input.maxAttempts);
      const shas = events.filter(e => e.type === 'IMPLEMENTATION_COMPLETED').map(e => e.payload.candidateSha);
      assert.deepEqual(shas, [candidate(1), candidate(2)]);
      assert.notEqual(shas[0], shas[1]);
      for (const e of events) if (e.type === 'VERIFICATION_FAILED') assert.equal(e.payload.reasonCode, 'TESTS_FAILED');
      assert.deepEqual((await effects(deps.root)).map(e => e.key), ['investigate', 'plan', 'implement:1', 'implement:2',
        ...(scenario === 'verify-fails-once' ? ['verify:2'] : [])]);
    }
    if (scenario !== 'blocked-then-ok') return;
    const before = await bytes(deps.root);
    assert.deepEqual((await resumeRun(deps, id)).state, state);
    assert.deepEqual(await bytes(deps.root), before);
    assert.deepEqual((await effects(deps.root)).map(e => e.key), ['investigate', 'plan']);
    await resumeBlocked(deps.ledger, id, { actor });
    assert.equal((await resumeRun(deps, id)).state.status, 'AWAITING_REVIEW');
    assert.deepEqual((await deps.ledger.read(id)).events.map(({ type, eventId }) => ({ type, eventId })),
      [...blocked, event('RUN_RESUMED', 'human:resumed:1'), ...attempt('1', true).slice(1)]);
    assert.deepEqual((await effects(deps.root)).map(e => e.key), ['investigate', 'plan', 'implement:1', 'verify:1']);
  });
}
await test('stub failed implementation consumes one attempt without verification or effect receipt', async t => {
  const deps = await setup(t);
  const implement = deps.stages.implement.bind(deps.stages);
  deps.stages.implement = ctx => ctx.attempt === 1 ? Promise.resolve({ outcome: 'failed', reasonCode: 'BUILD_FAILED' }) : implement(ctx);
  const { state } = await startRun(deps, input);
  assert.equal(state.verified?.candidateSha, candidate(2));
  assert.deepEqual((await deps.ledger.read(id)).events.map(({ type, eventId }) => ({ type, eventId })),
    [...implementing, event('IMPLEMENTATION_FAILED', 'implement:1:failed'), ...attempt('2', true)]);
  assert.deepEqual((await effects(deps.root)).map(e => e.key), ['investigate', 'plan', 'implement:2', 'verify:2']);
});
await test('stub plan failure is terminal and not cached', async t => {
  const deps = await setup(t);
  deps.stages.plan = () => Promise.resolve({ outcome: 'failed', reasonCode: 'NO_PLAN' });
  const { state } = await startRun(deps, input);
  assert.equal(state.status, 'FAILED');
  assert.equal(state.terminalReasonCode, 'NO_PLAN');
  assert.deepEqual((await effects(deps.root)).map(e => e.key), ['investigate']);
});
