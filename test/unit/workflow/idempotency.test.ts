import assert from 'node:assert/strict';
import { appendFile } from 'node:fs/promises';
import { test } from 'node:test';
import { approve } from '../../../src/workflow/review.ts';
import { resumeRun, startRun } from '../../../src/workflow/workflow.ts';
import { bytes, eventsPath, id, input, rejectsWith, review, setup, started } from './helpers.ts';

await test('stub repeated start validates identity before skipping completed phases', async t => {
  const deps = await started(t);
  const before = await bytes(deps.root);
  assert.deepEqual((await startRun(deps, input)).state, deps.result.state);
  assert.deepEqual(await bytes(deps.root), before);
  await rejectsWith(() => startRun(deps, { ...input, signal: { ...input.signal, ref: 'changed' } }), 'IDEMPOTENCY_CONFLICT');
  assert.deepEqual(await bytes(deps.root), before);
});
for (const [scenario, status] of [['happy', 'AWAITING_REVIEW'], ['happy', 'SUCCEEDED'], ['attempts-exhausted', 'FAILED'],
  ['clean', 'CLEAN'], ['escalate', 'ESCALATED']] as const) {
  await test(`stub resume inert at ${status}`, async t => {
    const deps = await started(t, scenario);
    if (status === 'SUCCEEDED') await approve(deps.ledger, id, review(deps.result.state));
    const { state } = await deps.ledger.read(id);
    assert.equal(state.status, status);
    const before = await bytes(deps.root);
    const result = await resumeRun(deps, id);
    assert.equal(result.halted, true);
    assert.deepEqual(result.state, state);
    assert.deepEqual(await bytes(deps.root), before);
  });
}
await test('stub resume never creates missing history', async t => {
  const deps = await setup(t);
  await rejectsWith(() => resumeRun(deps, id), 'LEDGER_NOT_FOUND');
});
await test('stub ledger corruption propagates rather than becoming a stage failure', async t => {
  const deps = await started(t);
  await appendFile(eventsPath(deps.root), 'bad\n');
  const before = await bytes(deps.root);
  await rejectsWith(() => resumeRun(deps, id), 'LEDGER_CORRUPT');
  assert.deepEqual(await bytes(deps.root), before);
});
