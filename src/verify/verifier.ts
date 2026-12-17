import { randomUUID } from 'node:crypto';
import { mkdir, lstat, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';
import { inspectFixture } from '../investigator/fixture.ts';
import { readValidatedInvestigation, type TreeSnapshot } from '../repair/index.ts';
import { isRunId } from '../run/events.ts';
import type { Stages } from '../workflow/stages.ts';
import { freezeCandidate, FreezeError, isHash, type FreezeOptions } from './freeze.ts';
import { runVerificationCheck } from './checks.ts';
import { buildCheckFacts, buildFacts, buildVerificationEvidence, type Facts, type Meta } from './evidence.ts';

interface Pin {path:string; sha256:string; checkId:string}
export interface VerifierConfig extends Pick<FreezeOptions,'authoritative'|'policy'> {
  workRoot: string;
  verifyRoot: string;
  evidenceRoot: string;
  checks: {regression:Pin; suite:Pin};
  nodePath?: string;
  timeoutMs?: number;
  now: () => Date;
  /** Mutation injection for tests only. Production must omit these hooks. */
  hooks?: Partial<Record<'afterFreeze'|'afterRegression'|'beforeSuite'|'afterSuite',()=>Promise<void>>>;
}
interface Context {runId:string; attempt:number; candidateSha:string}
async function directory(path: string) {
  if (!(await lstat(path)).isDirectory() || await realpath(path) !== path) throw new Error('INVALID_DIRECTORY');
  return path;
}
async function prepare(c: VerifierConfig, {runId,attempt,candidateSha}: Context) {
  if (!isRunId(runId) || !Number.isSafeInteger(attempt) || attempt < 1 || !isHash(candidateSha)) throw new Error('INVALID_CONTEXT');
  const name = 'attempt-'+String(attempt);
  const work = await realpath(c.workRoot);
  const attemptDir = join(work,runId,name);
  await mkdir(c.verifyRoot,{recursive:true,mode:0o700});
  const run = join(await realpath(c.verifyRoot),runId);
  const workDir = join(run,name);
  if ((attemptDir+sep).startsWith(workDir+sep) || (workDir+sep).startsWith(attemptDir+sep)) throw new Error('OVERLAP');
  await mkdir(run,{recursive:true,mode:0o700});
  await directory(run);
  await rm(workDir,{recursive:true,force:true});
  await mkdir(workDir,{mode:0o700});
  return {attemptDir,workDir};
}
async function copyTree(workDir: string, snapshot: TreeSnapshot) {
  const dir = join(workDir,'frozen-candidate');
  await mkdir(dir,{mode:0o700});
  for (const entry of snapshot.entries) {
    const path = join(dir,entry.path);
    if (entry.kind === 'dir') await mkdir(path,{mode:0o700});
    else if (entry.kind === 'file' && entry.content) await writeFile(path,entry.content,{mode:0o600,flag:'wx'});
    else throw new FreezeError('CANDIDATE_CHANGED');
  }
  return inspectFixture(workDir,'frozen-candidate');
}
function stop(f: Facts, reasonCode: string, verdict: 'fail'|'blocked' = 'blocked') {
  f.verdict = verdict;
  f.reasonCode = reasonCode;
}
async function checks(c: VerifierConfig, runId: string, workDir: string, dir: string, f: Facts, meta: Meta) {
  const run = (pin: Pin) => runVerificationCheck({nodePath:c.nodePath ?? process.execPath,checkSourcePath:pin.path,
    expectedCheckSha256:pin.sha256,checkId:pin.checkId,dir,workDir,timeoutMs:c.timeoutMs ?? 15000});
  const regression = await run(c.checks.regression);
  if (regression.kind === 'blocked') {
    stop(f,regression.reasonCode);
    return;
  }
  f.regression = buildCheckFacts(regression);
  meta.regressionDurationMs = regression.durationMs;
  await c.hooks?.afterRegression?.();
  const issue = await readValidatedInvestigation({evidenceRoot:c.evidenceRoot,investigator:c.authoritative},runId).catch(()=>null);
  if (issue?.fixture.treeSha256 !== f.candidate.preTreeSha256 || issue.checkId !== regression.checkId) {
    stop(f,'INVESTIGATION_EVIDENCE_INVALID');
    return;
  }
  const results = new Map(regression.cases.map(item=>[item.id,item.pass]));
  const prior = issue.cases.filter(item=>!item.pass);
  if (prior.some(item=>!results.has(item.id))) {
    stop(f,'REGRESSION_CASES_MISSING');
    return;
  }
  f.previouslyFailingNowPass = prior.every(item=>results.get(item.id));
  if (regression.kind === 'fail') {
    stop(f,'REGRESSION_STILL_FAILING','fail');
    return;
  }
  await c.hooks?.beforeSuite?.();
  const suite = await run(c.checks.suite);
  if (suite.kind === 'blocked') {
    stop(f,suite.reasonCode);
    return;
  }
  f.suite = buildCheckFacts(suite);
  meta.suiteDurationMs = suite.durationMs;
  await c.hooks?.afterSuite?.();
  if (suite.kind === 'fail') {
    stop(f,'SUITE_FAILED','fail');
    return;
  }
  f.verdict = 'pass';
  f.reasonCode = null;
}

async function evaluate(c: VerifierConfig, ctx: Context, paths: Awaited<ReturnType<typeof prepare>>, f: Facts, meta: Meta) {
  const {workDir,attemptDir} = paths;
  await directory(attemptDir);
  const options = {...c,attemptDir,expected:ctx};
  const {identity,snapshot} = await freezeCandidate(options);
  f.candidate = identity;
  f.freeze.treeSha256Before = identity.postTreeSha256;
  await c.hooks?.afterFreeze?.();
  const copy = await copyTree(workDir,snapshot);
  if (copy.treeSha256 !== identity.postTreeSha256) throw new FreezeError('CANDIDATE_CHANGED');
  await checks(c,ctx.runId,workDir,copy.dir,f,meta);
  const after = await inspectFixture(workDir,'frozen-candidate').catch(()=>null);
  f.freeze.treeSha256After = after?.treeSha256 ?? null;
  const original = await directory(attemptDir).then(()=>freezeCandidate(options)).catch(()=>null);
  f.freeze.originalUnchanged = original !== null;
  if (!original || after?.treeSha256 !== identity.postTreeSha256) stop(f,'CANDIDATE_CHANGED');
}

export async function verifyCandidate(c: VerifierConfig, ctx: Context): ReturnType<Stages['verify']> {
  try {
    const start = performance.now();
    const meta: Meta = {startedAt:c.now().toISOString(),endedAt:'',regressionDurationMs:null,suiteDurationMs:null,totalDurationMs:0};
    const paths = await prepare(c,ctx);
    // A failed freeze has no trusted tree or patch. Zero digests denote unavailable fields only on blocked records.
    const absent = '0'.repeat(64);
    const facts = buildFacts({candidate:{candidateSha:ctx.candidateSha,preTreeSha256:absent,postTreeSha256:absent,
      patchSha256:absent,changedPaths:[]},freeze:{treeSha256Before:absent,treeSha256After:null,originalUnchanged:null},
      regression:null,suite:null,previouslyFailingNowPass:null,verdict:'blocked',reasonCode:'VERIFIER_ERROR'});
    try { await evaluate(c,ctx,paths,facts,meta); }
    catch (error) { stop(facts,error instanceof FreezeError ? error.code : 'VERIFIER_ERROR'); }
    meta.endedAt = c.now().toISOString();
    meta.totalDurationMs = Math.round(performance.now()-start);
    const evidence = buildVerificationEvidence(facts,meta);
    const temp = join(paths.workDir,randomUUID()+'.tmp');
    await writeFile(temp,JSON.stringify(evidence)+'\n',{flag:'wx',mode:0o600,flush:true});
    await rename(temp,join(paths.workDir,'verification.json'));
    if (facts.verdict === 'pass') return {outcome:'ok',evidenceDigest:evidence.factsSha256};
    return {outcome:facts.verdict === 'fail' ? 'failed' : 'blocked',reasonCode:facts.reasonCode ?? 'VERIFIER_ERROR'};
  } catch { return {outcome:'blocked',reasonCode:'VERIFIER_ERROR'}; }
}
