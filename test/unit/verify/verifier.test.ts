import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, writeFile } from 'node:fs/promises';
import { hash, output } from '../investigator/helpers.ts';
import { verifyCandidate, parseVerificationEvidence } from '../../../src/verify/index.ts';
import { scenario } from './helpers.ts';

await test('repeatable verified facts are bound to one candidate',async t=>{
  const r = await scenario(t);
  const first = await verifyCandidate(r.config,r.ctx);
  const {facts,factsSha256} = await r.read();
  assert.deepEqual(first,{outcome:'ok',evidenceDigest:hash(JSON.stringify(facts))});
  assert.equal(facts.regression?.passCount,4);
  assert.equal(facts.suite?.passCount,16);
  assert.equal(facts.previouslyFailingNowPass,true);
  const text = await readFile(r.evidence,'utf8');
  assert.throws(()=>parseVerificationEvidence(text,{expectedCandidateSha:'a'.repeat(64)}),{code:'EVIDENCE_CANDIDATE_MISMATCH'});
  assert.deepEqual(await verifyCandidate(r.config,r.ctx),first);
  await r.bind((_,clean)=>clean+' ');
  assert.equal((await verifyCandidate(r.config,r.ctx)).outcome,'ok');
  assert.notEqual((await r.read()).factsSha256,factsSha256);
});
await test('a passing subset cannot omit a formerly failing case',async t=>{
  const r = await scenario(t);
  const full = output(false);
  const body = `console.log(${JSON.stringify(JSON.stringify({...full,cases:full.cases.slice(0,2)}))})`;
  const path = r.config.workRoot+'/subset.ts';
  await writeFile(path,body);
  r.config.checks.regression = {path,sha256:hash(body),checkId:full.checkId};
  assert.deepEqual(await verifyCandidate(r.config,r.ctx),{outcome:'blocked',reasonCode:'REGRESSION_CASES_MISSING'});
});
await test('missing runtime and hung script are blocked',async t=>{
  const r = await scenario(t);
  assert.deepEqual(await verifyCandidate({...r.config,nodePath:r.file+'.missing'},r.ctx),{outcome:'blocked',reasonCode:'RUNTIME_UNAVAILABLE'});
  assert.equal((await r.read()).facts.verdict,'blocked');
  const body = 'setInterval(()=>{},500)';
  const script = r.config.workRoot+'/hang.ts';
  await writeFile(script,body);
  r.config.checks.regression = {path:script,sha256:hash(body),checkId:'checkout-total-v1'};
  assert.deepEqual(await verifyCandidate({...r.config,timeoutMs:1000},r.ctx),{outcome:'blocked',reasonCode:'CHECK_TIMEOUT'});
  assert.equal((await r.read()).facts.reasonCode,'CHECK_TIMEOUT');
});
