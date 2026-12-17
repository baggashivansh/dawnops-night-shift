import assert from 'node:assert/strict';
import { test } from 'node:test';
import { appendFile } from 'node:fs/promises';
import { verifyCandidate } from '../../../src/verify/index.ts';
import { scenario } from './helpers.ts';

await test('broken, comment-only and rounding controls',async t=>{
  for (const variant of ['broken','comment','rounding']) {
    const r = await scenario(t);
    const rounding = variant==='rounding';
    await r.bind((broken,clean)=>rounding?clean.replace('taxCents = Math.round','taxCents = Math.floor'):broken+(variant==='comment'?'// comment':''));
    assert.deepEqual(await verifyCandidate(r.config,r.ctx),{outcome:'failed',reasonCode:rounding?'SUITE_FAILED':'REGRESSION_STILL_FAILING'});
    const {facts} = await r.read();
    assert.equal(facts.regression?.exitCode,rounding?0:1);
    if (rounding) assert.equal(facts.suite?.exitCode,1);
    else assert.equal(facts.suite,null);
  }
});
for (const when of ['before','afterRegression','afterSuite','wrong-sha']) {
  await test('mutation: '+when,async t=>{
    const r = await scenario(t);
    const mutate = () => appendFile(r.file,' ');
    if (when==='before') await mutate();
    if (when==='wrong-sha') r.ctx.candidateSha = 'b'.repeat(64);
    const result = await verifyCandidate({...r.config,hooks:{[when]:mutate}},r.ctx);
    assert.deepEqual(result,{outcome:'blocked',reasonCode:'CANDIDATE_CHANGED'});
    const {facts} = await r.read();
    assert.equal(facts.verdict,'blocked');
    if (when==='before'||when==='wrong-sha') assert.equal(facts.regression,null);
    else assert.equal(facts.suite?.passCount,16);
  });
}
