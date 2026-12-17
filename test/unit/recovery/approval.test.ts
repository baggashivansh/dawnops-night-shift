import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approve } from '../../../src/workflow/review.ts';
import { bytes, candidate, id, ledgerAt, rejectsWith, review } from '../workflow/helpers.ts';
import { child, crash, snapshot } from './helpers.ts';

for (const mode of ['approve', 'reject'] as const) {
  await test(`stub review survives fresh processes: ${mode}`, async t => {
    const root = await crash(t, 'happy', 'awaiting-review', 'finalize');
    const idle = await snapshot(root);
    assert.equal(idle.state.status, 'AWAITING_REVIEW');
    const binding = review(idle.state);
    await child(root, 'resume', 'happy');
    assert.deepEqual(await snapshot(root), idle);
    const ledger = await ledgerAt(root);
    await rejectsWith(() => approve(ledger, id, { ...binding, candidateSha: candidate(2) }), 'EVENT_REJECTED', 'CANDIDATE_MISMATCH');
    assert.deepEqual(await snapshot(root), idle);
    await child(root, mode, 'happy', binding.candidateSha, binding.evidenceDigest, mode === 'approve' ? 'kill-approved' : '');
    const decided = await snapshot(root);
    assert.equal(decided.events.length, idle.events.length + 1);
    assert.equal(decided.state.status, mode === 'approve' ? 'SUCCEEDED' : 'REJECTED');
    assert.equal(decided.state.decision?.candidateSha, binding.candidateSha);
    assert.equal(decided.state.decision.evidenceDigest, binding.evidenceDigest);
    const before = await bytes(root);
    await child(root, 'resume', 'happy');
    assert.deepEqual(await bytes(root), before);
    assert.deepEqual(await snapshot(root), decided);
  });
}
