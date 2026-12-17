import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyEvent, replay } from '../../../src/run/state.ts';
import { A, B, D, E, event, history, paths, pending, rejects, timestamp, types } from './helpers.ts';

await test('machine-only path ends at AWAITING_REVIEW with no decision', () => {
  const state = replay(history(paths.AWAITING_REVIEW));
  assert.equal(state.status, 'AWAITING_REVIEW');
  assert.equal(state.terminal, false);
  assert.deepEqual(state.verified, { candidateSha: A, evidenceDigest: D });
  assert.equal(state.inFlight, null);
  assert.equal(state.decision, null);
});

await test('SUCCEEDED is unreachable without HUMAN_APPROVED', () => {
  for (const [status, path] of Object.entries(paths)) {
    if (status !== 'SUCCEEDED') assert.notEqual(replay(history(path)).status, 'SUCCEEDED');
  }
  const review = replay(history(paths.AWAITING_REVIEW));
  for (const type of types) {
    if (type === 'HUMAN_APPROVED') continue;
    const next = () => applyEvent(review, event(type, 9));
    if (type === 'HUMAN_REJECTED' || type === 'RUN_CANCELLED') assert.notEqual(next().status, 'SUCCEEDED');
    else rejects(next, 'ILLEGAL_TRANSITION');
  }
});

await test('approval and rejection must match both verified candidate and evidence', () => {
  const state = replay(history(paths.AWAITING_REVIEW));
  for (const type of ['HUMAN_APPROVED', 'HUMAN_REJECTED'] as const) {
    for (const patch of [{ candidateSha: B }, { evidenceDigest: E }]) {
      rejects(() => applyEvent(state, event(type, 9, patch)), 'CANDIDATE_MISMATCH', 9);
    }
    const result = applyEvent(state, event(type, 9));
    assert.deepEqual(result.decision, { kind: type === 'HUMAN_APPROVED' ? 'APPROVED' : 'REJECTED',
      actor: 'Ada', candidateSha: A, evidenceDigest: D, at: timestamp });
  }
});

await test('rejection never leads to success', () => {
  const rejected = replay(history(paths.REJECTED));
  assert.equal(rejected.status, 'REJECTED');
  assert.equal(rejected.terminalReasonCode, 'TEST_FAILURE');
  rejects(() => applyEvent(rejected, event('HUMAN_APPROVED', 10)), 'ILLEGAL_TRANSITION', 10);
});

await test('verification start and results bind attempt and SHA', () => {
  for (const type of ['VERIFICATION_STARTED', 'VERIFICATION_PASSED', 'VERIFICATION_FAILED'] as const) {
    const state = replay(history(type === 'VERIFICATION_STARTED' ? pending : paths.VERIFYING));
    for (const patch of [{ candidateSha: B }, { attempt: 2 }]) {
      rejects(() => applyEvent(state, event(type, state.lastSequence + 1, patch)), 'CANDIDATE_MISMATCH');
    }
  }
});

const retry = { attempt: 2, candidateSha: B };
function secondVerification() {
  return [...history(paths.VERIFYING), event('VERIFICATION_FAILED', 8),
    event('IMPLEMENTATION_STARTED', 9, { attempt: 2 }), event('IMPLEMENTATION_COMPLETED', 10, retry),
    event('VERIFICATION_STARTED', 11, retry)];
}

await test('verification failure clears candidate; after retry B, approval for A fails', () => {
  const inputs = secondVerification();
  const failed = replay(inputs.slice(0, 8));
  assert.equal(failed.status, 'IMPLEMENTING');
  assert.equal(failed.candidate, null);
  assert.equal(failed.inFlight, null);
  assert.equal(failed.verified, null);
  const review = replay([...inputs, event('VERIFICATION_PASSED', 12, retry)]);
  assert.equal(review.attemptsStarted, 2);
  assert.deepEqual(review.verified, { candidateSha: B, evidenceDigest: D });
  rejects(() => applyEvent(review, event('HUMAN_APPROVED', 13)), 'CANDIDATE_MISMATCH', 13);
  assert.equal(applyEvent(review, event('HUMAN_APPROVED', 13, { candidateSha: B })).status, 'SUCCEEDED');
});

await test('attempts cannot skip, repeat, finish out of turn or exceed maxAttempts', () => {
  const exhausted = replay([...secondVerification(), event('VERIFICATION_FAILED', 12, retry)]);
  rejects(() => applyEvent(exhausted, event('IMPLEMENTATION_STARTED', 13, { attempt: 3 })), 'ILLEGAL_TRANSITION');
  const planned = replay(history(paths.PLANNED));
  rejects(() => applyEvent(planned, event('IMPLEMENTATION_STARTED', 5, { attempt: 2 })), 'ILLEGAL_TRANSITION');
  const running = replay(history(paths.IMPLEMENTING));
  for (const type of ['IMPLEMENTATION_COMPLETED', 'IMPLEMENTATION_FAILED'] as const) {
    rejects(() => applyEvent(running, event(type, 6, { attempt: 2 })), 'ILLEGAL_TRANSITION');
  }
  const failed = applyEvent(running, event('IMPLEMENTATION_FAILED', 6));
  assert.equal(failed.inFlight, null);
  assert.equal(failed.candidate, null);
  rejects(() => applyEvent(failed, event('IMPLEMENTATION_STARTED', 7)), 'ILLEGAL_TRANSITION');
});
