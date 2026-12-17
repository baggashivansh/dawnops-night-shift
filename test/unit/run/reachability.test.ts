import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RunError, type EventType } from '../../../src/run/events.ts';
import { applyEvent, replay, type RunState } from '../../../src/run/state.ts';
import { A, B, D, E, event, payloads, types } from './helpers.ts';

function alphabet() {
  const letters: { type: EventType; patch: Record<string, unknown> }[] = [];
  for (const type of types) {
    const fields = payloads[type];
    for (const attempt of 'attempt' in fields ? [1, 2] : [null]) {
      for (const candidateSha of 'candidateSha' in fields ? [A, B] : [null]) {
        for (const evidenceDigest of 'evidenceDigest' in fields ? [D, E] : [null]) {
          letters.push({ type, patch: { ...(attempt && { attempt }), ...(candidateSha && { candidateSha }),
            ...(evidenceDigest && { evidenceDigest }) } });
        }
      }
    }
  }
  return letters;
}

type Input = ReturnType<typeof event>;
const terminals = new Set(['CLEAN', 'FAILED', 'ESCALATED', 'SUCCEEDED', 'REJECTED', 'CANCELLED']);
function checkPath(state: RunState, path: Input[]) {
  assert.equal(state.terminal, terminals.has(state.status));
  if (state.status === 'AWAITING_REVIEW') assert.equal(path.at(-1)?.type, 'VERIFICATION_PASSED');
  if (state.status !== 'SUCCEEDED') return;
  assert.equal(state.decision?.kind, 'APPROVED');
  const approval = path.at(-1);
  assert.ok(approval?.type === 'HUMAN_APPROVED');
  const pass = path.slice(0, -1).findLast(input => input.type === 'VERIFICATION_PASSED');
  assert.ok(pass);
  for (const key of ['candidateSha', 'evidenceDigest'] as const) {
    const verified: unknown = Reflect.get(pass.payload, key);
    assert.equal(typeof verified, 'string');
    assert.equal(Reflect.get(approval.payload, key), verified);
    assert.equal(state.decision[key], verified);
  }
}

function expectedFailure(state: RunState, input: Input) {
  const verification = (state.status === 'IMPLEMENTING' && state.candidate !== null && input.type === 'VERIFICATION_STARTED')
    || (state.status === 'VERIFYING' && ['VERIFICATION_PASSED', 'VERIFICATION_FAILED'].includes(input.type));
  const decision = state.status === 'AWAITING_REVIEW' && ['HUMAN_APPROVED', 'HUMAN_REJECTED'].includes(input.type);
  if (verification || decision) {
    const binding = decision ? { ...state.verified } : { candidateSha: state.candidate?.sha, attempt: state.candidate?.attempt };
    if (Object.entries(binding).some(([key, value]) => Reflect.get(input.payload, key) !== value)) return 'CANDIDATE_MISMATCH';
    assert.fail('matching verification or decision was rejected');
  }
  return 'ILLEGAL_TRANSITION';
}

await test('breadth-first reachability: latest pass binds success, review follows pass, terminals absorb', () => {
  const first = event('RUN_CREATED');
  const queue = [{ state: replay([first]), path: [first] }];
  const seen = new Set<string>();
  const reached = new Set<string>();
  const successes = new Set<string>();
  const letters = alphabet();
  for (const { state, path } of queue) {
    reached.add(state.status);
    // Fresh IDs and contiguous sequences are guaranteed by construction, not control state.
    const key = JSON.stringify({ ...state, lastSequence: 0, eventIds: [] });
    if (seen.has(key)) continue;
    seen.add(key);
    assert.ok(seen.size < 1000, 'unexpected state explosion');
    for (const { type, patch } of letters) {
      const input = event(type, path.length + 1, patch);
      let next: RunState;
      try {
        next = applyEvent(state, input);
      } catch (error) {
        assert.ok(error instanceof RunError);
        assert.equal(error.code, expectedFailure(state, input));
        assert.equal(error.sequence, input.sequence);
        continue;
      }
      assert.equal(state.terminal, false);
      const extended = [...path, input];
      checkPath(next, extended);
      if (next.status === 'SUCCEEDED') successes.add(JSON.stringify([next.decision?.candidateSha, next.decision?.evidenceDigest]));
      queue.push({ state: next, path: extended });
    }
  }
  assert.equal(reached.size, 13);
  assert.equal(successes.size, 4);
});
