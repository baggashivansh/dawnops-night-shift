import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { runDemo } from '../../../src/demo/pipeline.ts';
import { refreshArtifacts } from '../../../src/demo/refresh.ts';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import { approveVerified } from '../../../src/workflow/approval.ts';
import { parseMorningSummary } from '../../../src/summary/morning.ts';
import { parseVerificationEvidence } from '../../../src/verify/evidence.ts';

const sha = '8b26dc3e43eef971defb59490b8281b61cd4d7a5b53fcf7dd919bc4e1a9ebc19';
async function temporary(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(),'night-watch-')));
  t.after(() => rm(root,{recursive:true,force:true}));
  return root;
}

void test('replay verifies captured repair, refresh binds quality and copied human decision', async t => {
  const repoRoot = await temporary(t);
  for (const path of ['fixtures/checkout-regression','evidence/m5/sonar','evidence/m4/negative-controls']) {
    await cp(path,join(repoRoot,path),{recursive:true});
  }
  const outDir = join(repoRoot,'demo');
  const options = {outDir,repoRoot};
  const read = (file:string) => readFile(join(outDir,file),'utf8');
  const result = await runDemo({...options,mode:'replay'});
  assert.equal(result.status,'AWAITING_REVIEW');
  assert.equal(result.candidateSha,sha);
  assert.equal(result.quality,'BLOCKED');
  assert.match(await read('quality-gate.json'),/SONAR_NOT_RUN/);
  const summary = parseMorningSummary(await read('run/morning-summary.json'));
  assert.equal(summary.repair.worker?.omegaStatus,'replayed');
  const {facts} = parseVerificationEvidence(JSON.parse(await read('run/verification.json')) as unknown,{expectedCandidateSha:sha});
  assert.deepEqual([facts.regression?.passCount,facts.regression?.caseCount,facts.suite?.passCount,facts.suite?.caseCount],[4,4,16,16]);
  const html = await read('control-center.html');
  assert.match(html,/DETERMINISTIC REPLAY/);
  assert.doesNotMatch(html,/REAL NIGHT WATCH/);
  const files = ['run/run-summary.json','run/investigation.json','run/attempt-1/candidate.json','run/attempt-1/task.md',
    'run/attempt-1/attempt.json','run/attempt-1/candidate-src/checkout.ts.txt','morning-report.html','report-data.json',
    'control-data.json','control-center.html','quality-gate.json','run/morning-summary.json','run/verification.json'];
  const before = await Promise.all(files.map(read));
  await refreshArtifacts(options);
  assert.deepEqual(await Promise.all(files.map(read)),before);
  const config = join(repoRoot,'evidence/final/quality-inputs.json');
  await mkdir(join(repoRoot,'evidence/final'));
  const inputs = {schemaVersion:1,sonarDir:'evidence/m5/sonar',sourceSha:'3c7171836ab739fe2af9748d7edba5d2a9dada99',vortexPath:null};
  await writeFile(config,JSON.stringify(inputs));
  assert.equal((await refreshArtifacts(options)).quality,'READY_FOR_REVIEW');
  const copy = join(repoRoot,'copy');
  const state = join(copy,'state');
  await cp(join(outDir,'state'),state,{recursive:true});
  const ledger = await FileLedger.open({root:join(state,'ledger')});
  const {runId} = result;
  const current = await ledger.read(runId);
  assert.ok(!current.events.some(event => event.type === 'HUMAN_APPROVED'));
  assert.ok(current.state.verified);
  await approveVerified({ledger,runId,actor:'reviewer',...current.state.verified,workRoot:join(state,'work'),
    authoritative:{fixturesRoot:join(state,'fixtures'),fixtureName:'checkout-regression/broken'}});
  await refreshArtifacts({outDir:copy,repoRoot});
  assert.match(await readFile(join(copy,'control-data.json'),'utf8'),/"status": "APPROVED"/);
  const sonar = join(repoRoot,inputs.sonarDir,'sonar-candidate.json');
  await writeFile(sonar,(await readFile(sonar,'utf8')).replace(sha,'a'.repeat(64)));
  assert.equal((await refreshArtifacts(options)).quality,'BLOCKED');
  assert.match(await read('quality-gate.json'),/STALE_ANALYSIS/);
  await writeFile(config,JSON.stringify({...inputs,sonarDir:'../escape'}));
  await assert.rejects(refreshArtifacts(options),/QUALITY_INPUTS_INVALID/);
  await rm(config);
  assert.equal((await runDemo({...options,mode:'replay',force:true})).status,'AWAITING_REVIEW');
});

void test('demo rejects unmarked output and symlinks', async t => {
  const root = await temporary(t);
  const link = join(root,'link');
  await symlink(root,link);
  for (const outDir of [root,link]) {
    for (const force of [false,true]) await assert.rejects(runDemo({mode:'replay',outDir,force}),/DEMO_OUT_EXISTS/);
  }
});

void test('replay refuses unsafe workspace', async t => {
  const root = await temporary(t);
  for (const dir of ['candidate',root,join(root,'candidate')]) {
    assert.equal(spawnSync(process.execPath,['src/demo/replay-omega.ts','--cwd',dir]).status,2);
  }
});
