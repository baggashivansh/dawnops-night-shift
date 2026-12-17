import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import { B, E, paths, types } from '../run/helpers.ts';
import { append, draft, id, now, rejectsWith, setup } from './helpers.ts';

async function digest(file: string) {
  return createHash('sha256').update(await readFile(file)).digest('hex');
}
await test('verification survives restart; approval binds both fields and excludes reserved actors', async t => {
  const { ledger, file, root } = await setup(t, paths.AWAITING_REVIEW);
  const before = await digest(file);
  const reopened = await FileLedger.open({ root, now });
  assert.deepEqual(await reopened.read(id), await ledger.read(id));
  assert.equal((await reopened.read(id)).state.status, 'AWAITING_REVIEW');
  for (const patch of [{ candidateSha: B }, { evidenceDigest: E }, { actor: 'OmEgA' }]) {
    await rejectsWith(() => reopened.appendHuman(id, draft('HUMAN_APPROVED', 9, patch)), 'EVENT_REJECTED',
      'actor' in patch ? 'MALFORMED_EVENT' : 'CANDIDATE_MISMATCH');
    assert.equal(await digest(file), before);
  }
});
await test('no early approval', async t => {
  const { ledger, file } = await setup(t, paths.VERIFYING);
  const before = await digest(file);
  await rejectsWith(() => ledger.appendHuman(id, draft('HUMAN_APPROVED')), 'EVENT_REJECTED', 'ILLEGAL_TRANSITION');
  assert.equal(await digest(file), before);
});
for (const status of ['SUCCEEDED', 'REJECTED'] as const) {
  await test(status + ' absorbs every fresh event including approval', async t => {
    const { ledger, file } = await setup(t, paths[status]);
    const before = await digest(file);
    for (const type of types) {
      await rejectsWith(() => append(ledger, draft(type)), 'EVENT_REJECTED', 'ILLEGAL_TRANSITION');
      assert.equal(await digest(file), before);
    }
  });
}
await test('second verification replaces candidate binding', async t => {
  const { ledger, file } = await setup(t, paths.VERIFYING);
  const candidate = { attempt: 2, candidateSha: B };
  for (const item of [draft('VERIFICATION_FAILED', 8), draft('IMPLEMENTATION_STARTED', 9, { attempt: 2 }),
    draft('IMPLEMENTATION_COMPLETED', 10, candidate), draft('VERIFICATION_STARTED', 11, candidate),
    draft('VERIFICATION_PASSED', 12, candidate)]) await append(ledger, item);
  const before = await digest(file);
  await rejectsWith(() => append(ledger, draft('HUMAN_APPROVED')), 'EVENT_REJECTED', 'CANDIDATE_MISMATCH');
  assert.equal(await digest(file), before);
  const result = await append(ledger, draft('HUMAN_APPROVED', 13, { candidateSha: B }));
  assert.equal(result.state.status, 'SUCCEEDED');
  assert.equal(result.state.decision?.candidateSha, B);
});
