import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendFile, unlink, symlink, writeFile } from 'node:fs/promises';
import { freezeCandidate } from '../../../src/verify/index.ts';
import { defaultPolicy } from '../../../src/repair/index.ts';
import { scenario } from './helpers.ts';

await test('freeze checks identity, policy, missing and malformed receipts',async t=>{
  const r = await scenario(t);
  assert.equal((await freezeCandidate(r.freeze)).identity.candidateSha,r.ctx.candidateSha);
  await assert.rejects(freezeCandidate({...r.freeze,policy:{...defaultPolicy,maxChangedLines:0}}),{code:'CANDIDATE_POLICY_VIOLATION'});
  await unlink(r.receipt);
  await assert.rejects(freezeCandidate(r.freeze),{code:'CANDIDATE_RECEIPT_INVALID'});
  await writeFile(r.receipt,'{');
  await assert.rejects(freezeCandidate(r.freeze),{code:'CANDIDATE_RECEIPT_INVALID'});
  await r.bind(b=>b);
  assert.deepEqual((await freezeCandidate(r.freeze)).identity.changedPaths,[]);
});
await test('one byte, addition and symlink are detected',async t=>{
  const r = await scenario(t);
  const changed = () => assert.rejects(freezeCandidate(r.freeze),{code:'CANDIDATE_CHANGED'});
  await writeFile(r.file+'.extra','x');
  await changed();
  await unlink(r.file+'.extra');
  await appendFile(r.file,' ');
  await changed();
  await unlink(r.file);
  await symlink(r.receipt,r.file);
  await changed();
});
