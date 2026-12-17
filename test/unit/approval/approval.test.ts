import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendFile, readFile, symlink, unlink, writeFile } from 'node:fs/promises';
import { scenario } from '../verify/helpers.ts';
import { bytes, id, review } from '../workflow/helpers.ts';
import { approveVerified, rejectVerified } from '../../../src/workflow/approval.ts';

for (const mode of ['exact','restored','mutations','reject','stop']) {
  await test('verified decision: '+mode, async t => {
    const r = await scenario(t, mode === 'stop' ? 'stop' : 'pass');
    const {ledger,root} = r.deps;
    const binding = mode === 'stop' ? {actor:'reviewer',candidateSha:r.ctx.candidateSha,evidenceDigest:'b'.repeat(64)} : review(r.state);
    const op = {...binding,ledger,runId:id,workRoot:r.config.workRoot,authoritative:r.config.authoritative};
    async function denied(code:string, action = () => approveVerified(op)) {
      const before = await bytes(root);
      await assert.rejects(action(),{code});
      assert.deepEqual(await bytes(root),before);
    }
    if (mode === 'stop') return denied('NOT_AWAITING_REVIEW');
    if (mode === 'exact') {
      await denied('CANDIDATE_MISMATCH',()=>approveVerified({...op,candidateSha:'a'.repeat(64)}));
      await denied('EVIDENCE_MISMATCH',()=>approveVerified({...op,evidenceDigest:'a'.repeat(64)}));
      await denied('EVIDENCE_MISMATCH',()=>rejectVerified({...op,evidenceDigest:'a'.repeat(64),reasonCode:'DECLINED'}));
    }
    const original = await readFile(r.file);
    if (mode !== 'exact') await appendFile(r.file,' ');
    if (mode === 'reject') {
      await rejectVerified({...op,reasonCode:'DECLINED'});
      await denied('NOT_AWAITING_REVIEW');
      assert.equal((await ledger.read(id)).state.status,'REJECTED');
      return;
    }
    if (mode === 'mutations') {
      await denied('CANDIDATE_CHANGED');
      await writeFile(r.file,original);
      await writeFile(r.file+'.extra','x');
      await denied('CANDIDATE_CHANGED');
      await unlink(r.file+'.extra');
      await unlink(r.file);
      await symlink(r.receipt,r.file);
      return denied('CANDIDATE_CHANGED');
    }
    // Content addressing accepts restored bytes, regardless of edit history.
    if (mode === 'restored') await writeFile(r.file,original);
    assert.equal((await approveVerified(op)).state.status,'SUCCEEDED');
  });
}
