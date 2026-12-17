import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hash } from '../../../src/verify/checks.ts';
import { buildQualityGate } from '../../../src/quality/gate.ts';
import { parseSonarResult } from '../../../src/quality/sonar.ts';
import { parseVortexResult } from '../../../src/quality/vortex.ts';
import { inputs, sha, synthetic } from './helpers.ts';

await test('UNAVAILABLE !== PASS; optional absence and deterministic digest',()=>{
  const gate = buildQualityGate(inputs());
  assert.equal(gate.overall,'READY_FOR_REVIEW');
  assert.equal(gate.signals.vortex.status,'UNAVAILABLE');
  assert.deepEqual(gate.optionalUnavailable,['vortex']);
  const {qualityGateSha256,...fields} = gate;
  assert.equal(hash(JSON.stringify(fields)),qualityGateSha256);
  assert.deepEqual(buildQualityGate(inputs()),gate);
});
await test('Sonar classification fails closed',()=>{
  const s = synthetic();
  const parse = (v:unknown)=>parseSonarResult(v,{subject:'candidate',expectedSha:sha});
  for (const bad of ['{',{...s,extra:true},{...s,measures:{ncloc:-1}},{...s,subject:'dawnops-source'}]) {
    assert.equal(parse(bad).reasonCode,'SONAR_RESULT_INVALID');
  }
  assert.equal(parse({...s,ceTaskStatus:'FAILED'}).reasonCode,'ANALYSIS_INCOMPLETE');
  assert.equal(parse({...s,qualityGate:{...s.qualityGate,status:'NONE'}}).reasonCode,'NO_QUALITY_GATE');
  for (const [value,reason] of [[null,'SONAR_NOT_RUN'],[{...s,analyzedSha:'f'.repeat(64)},'STALE_ANALYSIS']] as const) {
    const signal = parse(value);
    assert.equal(signal.status,'UNAVAILABLE');
    assert.equal(signal.reasonCode,reason);
    assert.equal(buildQualityGate({...inputs(),sonar:[signal]}).overall,'BLOCKED');
  }
  const data = inputs();
  data.sonar[0] = parse({...s,qualityGate:{...s.qualityGate,status:'ERROR'}});
  assert.deepEqual(buildQualityGate(data).blockedBy,['sonarCandidate']);
});
await test('Vortex PASS requires tool and SHA; optional FAIL blocks',()=>{
  const v = {schemaVersion:1,status:'PASS',tool:{name:'test',version:'1'},analyzedSha:sha,reasonCode:null,detail:'test'};
  assert.equal(parseVortexResult(v).status,'PASS');
  for (const bad of [{...v,tool:null},{...v,analyzedSha:null}]) assert.equal(parseVortexResult(bad).reasonCode,'VORTEX_RESULT_INVALID');
  assert.deepEqual(buildQualityGate({...inputs(),vortex:parseVortexResult({...v,status:'FAIL'})}).blockedBy,['vortex']);
});
for (const failure of ['candidateVerified','trustedChecks','patchPolicy','sonarCandidate'] as const) {
  await test('blocks '+failure,()=>{
    const data = inputs();
    const {candidate,patch,verification} = data.summary;
    assert.ok(candidate && patch && verification.suite);
    if (failure==='candidateVerified') verification.previouslyFailingNowPass = false;
    if (failure==='trustedChecks') verification.suite.pass = false;
    if (failure==='patchPolicy') patch.policyViolationCodes.push('INVALID');
    if (failure==='sonarCandidate') candidate.candidateSha = 'b'.repeat(64);
    const gate = buildQualityGate(data);
    assert.equal(gate.overall,'BLOCKED');
    assert.deepEqual(gate.blockedBy,[failure]);
  });
}
