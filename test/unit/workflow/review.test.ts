import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approve, cancel, reject, resumeBlocked } from '../../../src/workflow/review.ts';
import { actor, bytes, candidate, id, rejectsWith, review, started } from './helpers.ts';

await test('stub approval binds the human decision and is idempotent only for identical input', async t => {
  const { ledger, result, root } = await started(t);
  const binding = review(result.state);
  const human = t.mock.method(ledger, 'appendHuman');
  const { state, event, duplicate } = await approve(ledger, id, binding);
  assert.equal(human.mock.callCount(), 1);
  assert.equal(duplicate, false);
  assert.equal(event.eventId, `${id}:human:approved`);
  assert.equal(state.status, 'SUCCEEDED');
  assert.deepEqual(state.decision, { kind: 'APPROVED', ...binding, at: event.timestamp });
  const before = await bytes(root);
  assert.equal((await approve(ledger, id, binding)).duplicate, true);
  await rejectsWith(() => approve(ledger, id, { ...binding, actor: 'other' }), 'IDEMPOTENCY_CONFLICT');
  assert.equal((await ledger.read(id)).events.filter(e => e.type === 'HUMAN_APPROVED').length, 1);
  assert.deepEqual(await bytes(root), before);
});
await test('stub review requires explicit current evidence, candidate and non-reserved actor', async t => {
  const { ledger, result, root } = await started(t, 'verify-fails-once');
  const binding = review(result.state);
  assert.equal(binding.candidateSha, candidate(2));
  const before = await bytes(root);
  for (const patch of [{ candidateSha: candidate(1) }, { evidenceDigest: '0'.repeat(64) }]) {
    await rejectsWith(() => approve(ledger, id, { ...binding, ...patch }), 'EVENT_REJECTED', 'CANDIDATE_MISMATCH');
    await rejectsWith(() => reject(ledger, id, { ...binding, ...patch, reasonCode: 'UNSAFE' }), 'EVENT_REJECTED', 'CANDIDATE_MISMATCH');
  }
  for (const reserved of ['SYSTEM', 'OmEgA', 'tirion', 'bot', 'workflow', 'automation', 'machine', 'auto', 'dawnops']) {
    await rejectsWith(() => approve(ledger, id, { ...binding, actor: reserved }), 'EVENT_REJECTED', 'MALFORMED_EVENT');
  }
  await rejectsWith(() => resumeBlocked(ledger, id, { actor }), 'EVENT_REJECTED', 'ILLEGAL_TRANSITION');
  assert.deepEqual(await bytes(root), before);
  assert.equal((await approve(ledger, id, binding)).state.status, 'SUCCEEDED');
});
await test('stub rejection cannot be reversed', async t => {
  const { ledger, result } = await started(t);
  const binding = review(result.state);
  const { event, state } = await reject(ledger, id, { ...binding, reasonCode: 'UNSAFE' });
  assert.equal(event.eventId, `${id}:human:rejected`);
  assert.equal(state.status, 'REJECTED');
  assert.equal(state.terminalReasonCode, 'UNSAFE');
  assert.deepEqual(state.decision, { ...binding, at: event.timestamp, kind: 'REJECTED' });
  await rejectsWith(() => approve(ledger, id, binding), 'EVENT_REJECTED', 'ILLEGAL_TRANSITION');
});
for (const scenario of ['happy', 'blocked-then-ok'] as const) {
  await test(`stub ${scenario}: human cancellation only, no event type injection`, async t => {
    const { ledger, result } = await started(t, scenario);
    assert.equal(result.state.status, scenario === 'happy' ? 'AWAITING_REVIEW' : 'BLOCKED');
    if (scenario === 'blocked-then-ok') {
      await rejectsWith(() => approve(ledger, id, { actor, candidateSha: candidate(1), evidenceDigest: 'a'.repeat(64) }),
        'EVENT_REJECTED', 'ILLEGAL_TRANSITION');
    }
    const payload = { actor, reasonCode: 'STOP_REQUESTED' };
    await rejectsWith(() => ledger.appendMachine(id, { eventId: 'wrong', type: 'RUN_CANCELLED', payload }), 'WRONG_APPEND_PATH');
    await rejectsWith(() => ledger.appendHuman(id, { eventId: 'wrong', type: 'RUN_FAILED', payload }), 'WRONG_APPEND_PATH');
    const op = { ...payload, type: 'RUN_FAILED' };
    const { state, event } = await cancel(ledger, id, op);
    assert.equal(event.type, 'RUN_CANCELLED');
    assert.equal(event.eventId, `${id}:human:cancelled`);
    assert.equal(state.status, 'CANCELLED');
    assert.equal(state.terminalReasonCode, payload.reasonCode);
  });
}
