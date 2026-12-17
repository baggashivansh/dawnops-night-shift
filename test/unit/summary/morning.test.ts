import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile,writeFile } from 'node:fs/promises';
import { scenario } from '../verify/helpers.ts';
import { buildMorningSummary,loadMorningSummaryInputs,parseMorningSummary } from '../../../src/summary/morning.ts';
for (const mode of ['pass','stop','block'] as const) {
  await test('morning: '+mode,async t=>{
    const r = await scenario(t,mode);
    const load = () => loadMorningSummaryInputs({...r.config,...r.ctx,ledger:r.deps.ledger});
    const inputs = await load();
    const s = buildMorningSummary(inputs);
    const text = JSON.stringify(s);
    assert.equal(JSON.stringify(buildMorningSummary(inputs)),text);
    assert.deepEqual(parseMorningSummary(text),s);
    assert.doesNotMatch(text,/private|@@|sessionId|\/tmp\/|stdout|HOME/);
    assert.equal(s.issue.failingCases.length,2);
    assert.equal(s.patch?.totalChangedLines,2);
    assert.equal(s.repair.worker?.toolCalls,3);
    assert.equal(s.verification.verdict,mode==='pass'?'pass':mode==='stop'?'not-run':'blocked');
    assert.equal(s.humanReview.status,mode==='pass'?'awaiting-review':'not-ready');
    if (mode==='pass') {
      assert.equal(s.verification.suite?.passCount,16);
      const original = await readFile(r.evidence,'utf8');
      for (const value of [s.verification.evidenceDigest,r.ctx.candidateSha]) {
        assert.ok(value);
        await writeFile(r.evidence,original.replace(value,'f'.repeat(64)));
        await assert.rejects(load(),{code:'SUMMARY_INCONSISTENT'});
      }
    }
  });
}
