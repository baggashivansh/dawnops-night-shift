import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ctx, file, evidence, hash, output } from '../investigator/helpers.ts';
import { candidateIdentity, computePatchSha256 } from '../../../src/repair/identity.ts';
import { inspectFixture } from '../../../src/investigator/fixture.ts';
import { evaluatePatch } from '../../../src/repair/policy.ts';
import { snapshotTree } from '../../../src/repair/snapshot.ts';
import { readFile, writeFile,mkdir,symlink,stat } from 'node:fs/promises';
import { join } from 'node:path';
import { harness } from './helpers.ts';
import { createRepairStages } from '../../../src/repair/stage.ts';
async function checkAttempt(dir: string, outcome: string, reasonCode: string | null) {
  const path = join(dir, 'attempt.json');
  assert.equal((await stat(path)).mode & 0o7777, 0o600);
  const raw = await readFile(path, 'utf8');
  assert.doesNotMatch(raw, /discount|harmless|private|@@|---|\+\+\+|process\.env|"diff"/i);
  const data = JSON.parse(raw) as Record<string, unknown>;
  assert.ok(data.worker && typeof data.worker === 'object' && 'outcome' in data.worker);
  assert.ok(Array.isArray(data.violations));
  if (reasonCode === 'PATCH_POLICY_VIOLATION') assert.ok(data.violations.some((v: unknown) =>
    typeof v === 'object' && v && 'code' in v && v.code === 'FILE_ADDED'));
  const changed = outcome === 'ok' || reasonCode === 'PATCH_POLICY_VIOLATION' || reasonCode === 'SMOKE_CHECK_FAILED';
  assert.deepEqual(data, {schemaVersion:1,attempt:ctx.attempt,outcome,reasonCode,worker:data.worker,
    violations:data.violations,changedPaths:changed ? ['src/checkout.ts'] : [],
    changedLinesTotal:reasonCode === 'SMOKE_CHECK_FAILED' ? 1 : changed ? 2 : 0,
    contractSha256:hash(await readFile(join(dir,'task.md')))});
}
for (const [outcome, reasonCode, action] of [
  ['blocked', 'WORKER_TIMEOUT', 'setInterval(() => {}, 1000);'],
  ['blocked', 'WORKER_UNAVAILABLE', ''],
  ['failed', 'PATCH_POLICY_VIOLATION', "fix(); fs.writeFileSync(dir+'/extra','bad');"],
  ['failed', 'SMOKE_CHECK_FAILED', "fs.appendFileSync(file,'// harmless');"],
  ['failed', 'NO_CHANGE', ''],
] as const) {
  await test(`stage retains failed attempt: ${reasonCode}`, async t => {
    const c = await harness(t, action);
    if (reasonCode === 'WORKER_TIMEOUT') c.worker.deadlineMs = 1000;
    if (reasonCode === 'WORKER_UNAVAILABLE') c.worker.hostTirionDir += '-missing';
    const stages = createRepairStages(c);
    assert.equal((await stages.investigate(ctx)).outcome, 'issue');
    assert.deepEqual(await stages.implement(ctx), { outcome, reasonCode });
    const dir = join(c.workRoot, ctx.runId, 'attempt-1');
    await checkAttempt(dir, outcome, reasonCode);
    await assert.rejects(stat(join(dir, 'candidate.json')), { code: 'ENOENT' });
  });
}

await test('private receipt binds actual diff and contract even on nonzero worker exit', async t => {
  const c = await harness(t, 'fix(); process.exit(7);');
  const stages = createRepairStages(c);
  await stages.investigate(ctx);
  const result = await stages.implement(ctx);
  const dir = join(c.workRoot, ctx.runId, 'attempt-1');
  await checkAttempt(dir, 'ok', null);
  const path = join(dir, 'candidate.json');
  assert.equal((await stat(path)).mode & 0o7777, 0o600);
  const data = JSON.parse(await readFile(path, 'utf8')) as Record<string, unknown>;
  const contract = await readFile(join(dir, 'task.md'), 'utf8');
  for (const item of output(true).cases) assert.equal(contract.includes(item.id), !item.pass);
  assert.equal(data.contractSha256, hash(contract));
  assert.equal(data.nonAuthoritativeSmoke, true);
  assert.equal(data.smoke, 'clean');
  assert.ok(data.worker && typeof data.worker === 'object' && 'exitCode' in data.worker);
  assert.equal(data.worker.exitCode, 7);
  const before = await inspectFixture(c.investigator.fixturesRoot, 'broken');
  const after = await inspectFixture(dir, 'candidate');
  const baseline = await snapshotTree(before.dir);
  for (const entry of baseline.entries) entry.mode = entry.kind === 'dir' ? 0o700 : 0o600;
  const decision = evaluatePatch(baseline, await snapshotTree(after.dir));
  assert.equal(decision.accepted, true);
  assert.deepEqual(data.policy, decision);
  const identity = candidateIdentity({ preTreeSha256: before.treeSha256, postTreeSha256: after.treeSha256,
    patchSha256: computePatchSha256(decision.changes), changedPaths: ['src/checkout.ts'] });
  assert.deepEqual(data.identity, identity);
  assert.deepEqual(result, { outcome: 'ok', candidateSha: identity.candidateSha });
});

await test('invalid evidence blocks before workspace, verification unavailable',async t=>{
 const c=await harness(t);const stages=createRepairStages(c);const invalid={outcome:'blocked',reasonCode:'INVESTIGATION_EVIDENCE_INVALID'};
 assert.deepEqual(await stages.implement(ctx),invalid);await stages.investigate(ctx);const data=await evidence(c.evidenceRoot);
 for(const bad of [{...data,extra:true},{...data,factsSha256:'0'.repeat(64)},{...data,facts:{...data.facts,verdict:'clean'}}]){
 await writeFile(file(c.evidenceRoot),JSON.stringify(bad));assert.deepEqual(await stages.implement(ctx),invalid);}
 await assert.rejects(stat(join(c.workRoot,ctx.runId)));assert.deepEqual(await stages.verify({...ctx,candidateSha:'x'}),{outcome:'blocked',reasonCode:'NOT_IMPLEMENTED_IN_M3'});
});
await test('reject linked run root; replace stale attempt; no change fails',async t=>{
 const c=await harness(t);const stages=createRepairStages(c);await stages.investigate(ctx);const run=join(c.workRoot,ctx.runId);await symlink(c.evidenceRoot,run);
 assert.equal((await stages.implement(ctx)).outcome,'blocked');const workRoot=join(c.workRoot,'other');await mkdir(join(workRoot,ctx.runId,'attempt-1'),{recursive:true});
 assert.deepEqual(await createRepairStages({...c,workRoot}).implement(ctx),{outcome:'failed',reasonCode:'NO_CHANGE'});
});
