import assert from 'node:assert/strict';
import { readFile, writeFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { harness, source } from '../repair/helpers.ts';
import { setup, id, input } from '../workflow/helpers.ts';
import { startRun } from '../../../src/workflow/workflow.ts';
import { inspectFixture } from '../../../src/investigator/fixture.ts';
import { candidateIdentity, computePatchSha256, snapshotTree, evaluatePatch } from '../../../src/repair/index.ts';
import { createVerifiedStages, pinChecks, parseVerificationEvidence } from '../../../src/verify/index.ts';

export async function scenario(t: TestContext, mode: 'stop'|'pass'|'block'|'smoke' = 'stop') {
  const base = await setup(t);
  const c = await harness(t, mode === 'smoke' ? "fs.appendFileSync(file,'// comment')" : 'fix();');
  const checks = pinChecks();
  if (mode === 'block') checks.suite.sha256 = '0'.repeat(64);
  const verifyRoot = join(c.workRoot, 'verify');
  const config = {...c, authoritative:c.investigator, verifyRoot, checks};
  const deps = {...base, stages:createVerifiedStages(c,config)};
  const {state} = await startRun(mode === 'stop' ? {...deps,stopAt:'VERIFYING'} : deps,input);
  const attemptDir = join(c.workRoot,id,'attempt-1');
  const file = join(attemptDir,'candidate',source);
  const receipt = join(attemptDir,'candidate.json');
  const evidence = join(verifyRoot,id,'attempt-1','verification.json');
  const ctx = {runId:id,attempt:1,candidateSha:state.candidate?.sha ?? ''};
  const freeze = {attemptDir,authoritative:c.investigator,expected:ctx};
  async function read() {
    assert.equal((await stat(evidence)).mode & 0o777,0o600);
    const text = await readFile(evidence,'utf8');
    assert.doesNotMatch(text,/private output|stdout|stderr|@@|\/tmp\/|HOME/);
    return parseVerificationEvidence(text,{expectedCandidateSha:ctx.candidateSha});
  }
  async function bind(change: (broken:string, clean:string) => string) {
    const original = await inspectFixture(c.investigator.fixturesRoot,'broken');
    const broken = await readFile(join(original.dir,source),'utf8');
    const clean = await readFile(file,'utf8');
    await writeFile(file,broken);
    const baseline = await snapshotTree(join(attemptDir,'candidate'));
    await writeFile(file,change(broken,clean));
    const post = await inspectFixture(attemptDir,'candidate');
    const {changes} = evaluatePatch(baseline,await snapshotTree(post.dir));
    const identity = candidateIdentity({preTreeSha256:original.treeSha256,postTreeSha256:post.treeSha256,
      patchSha256:computePatchSha256(changes),changedPaths:changes.map(item=>item.path)});
    ctx.candidateSha = identity.candidateSha;
    await writeFile(receipt,JSON.stringify({identity}));
  }
  return {config,deps,state,ctx,freeze,file,receipt,evidence,read,bind};
}
