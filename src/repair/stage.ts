import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { buildFacts, factsDigest, type Evidence } from '../investigator/evidence.ts';
import { inspectFixture } from '../investigator/fixture.ts';
import { runTrustedCheck, type InvestigatorConfig } from '../investigator/investigator.ts';
import { parseCheckOutput } from '../investigator/result.ts';
import { createNightWatchStages } from '../investigator/stages.ts';
import { isRunId } from '../run/events.ts';
import type { Stages, StageContext } from '../workflow/stages.ts';
import { buildRepairContract } from './contract.ts';
import { assertCandidateUnchanged, candidateIdentity, computePatchSha256 } from './identity.ts';
import { defaultPolicy, evaluatePatch, verifyProtectedAssets, type PatchPolicy, type Violation, type ProtectedAsset } from './policy.ts';
import { snapshotTree } from './snapshot.ts';
import { runRepairWorker, type WorkerConfig } from './worker.ts';
import { createCandidateWorkspace } from './workspace.ts';

export interface RepairConfig {
  investigator: InvestigatorConfig; workRoot: string; evidenceRoot: string; worker: WorkerConfig;
  policy?: PatchPolicy; protectedAssets: readonly ProtectedAsset[]; now: () => Date;
}
const blocked = (reasonCode: string) => ({outcome:'blocked' as const,reasonCode});
const failed = (reasonCode: string) => ({outcome:'failed' as const,reasonCode});
export const readValidatedInvestigation = investigation as (
  config: { evidenceRoot: string; investigator: Pick<InvestigatorConfig, 'fixtureName'> }, runId: string,
) => ReturnType<typeof investigation>;
async function investigation(c: RepairConfig, runId: string) {
  if (!isRunId(runId)) return null;
  const dir = join(c.evidenceRoot,runId), path = join(dir,'investigation.json');
  const stat = await lstat(path);
  if (!(await lstat(dir)).isDirectory() || !stat.isFile() || stat.size > 32768) return null;
  const data = JSON.parse(await readFile(path,'utf8')) as Evidence;
  const { facts, inspectedAt, durationMs } = data;
  const { schemaVersion, checkId, cases, checkSha256 } = facts;
  const output = parseCheckOutput(JSON.stringify({schemaVersion,checkId,cases})+'\n');
  const name = c.investigator.fixtureName;
  const canonical = buildFacts(output,checkSha256,{name,treeSha256:facts.fixture.treeSha256});
  const validHash = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
  if (!validHash(checkSha256) || !validHash(canonical.fixture.treeSha256) || canonical.verdict !== 'issue'
    || new Date(inspectedAt).toISOString() !== inspectedAt || !Number.isSafeInteger(durationMs) || durationMs < 0) return null;
  const expected: Evidence = {facts:canonical,factsSha256:factsDigest(canonical),inspectedAt,durationMs,
    command:{runtime:'node',script:'checks/checkout-total',argv:[name]}};
  return isDeepStrictEqual(data,expected) ? canonical : null;
}
async function freshAttempt(root: string, {runId,attempt}: StageContext) {
  if (!isRunId(runId) || !Number.isSafeInteger(attempt) || attempt < 1) throw new Error('INVALID_ATTEMPT');
  await mkdir(root,{recursive:true,mode:0o700});
  const run = join(await realpath(root),runId);
  await mkdir(run,{recursive:true,mode:0o700});
  if (!(await lstat(run)).isDirectory() || await realpath(run) !== run) throw new Error('INVALID_RUN_DIRECTORY');
  const path = join(run,'attempt-'+String(attempt));
  await rm(path,{recursive:true,force:true});
  return path;
}
async function publish(dir: string, name: 'candidate.json' | 'attempt.json', receipt: unknown) {
  const temp = join(dir,randomUUID()+'.tmp');
  await writeFile(temp,JSON.stringify(receipt)+'\n',{flag:'wx',mode:0o600,flush:true});
  await rename(temp,join(dir,name));
}
async function repair(c: RepairConfig, ctx: StageContext) {
  const facts = await investigation(c,ctx.runId).catch(() => null);
  if (!facts) return blocked('INVESTIGATION_EVIDENCE_INVALID');
  const attemptDir = await freshAttempt(c.workRoot,ctx);
  const ws = await createCandidateWorkspace({...c.investigator,attemptDir});
  if (ws.preTreeSha256 !== facts.fixture.treeSha256) return blocked('INVESTIGATION_EVIDENCE_INVALID');
  const policy = c.policy ?? defaultPolicy;
  const contract = buildRepairContract({failingCases:facts.cases.filter(item => !item.pass),policy});
  const worker = await runRepairWorker(c.worker,ws,contract);
  const contractSha256 = createHash('sha256').update(contract).digest('hex');
  const summary = {violations: [] as Violation[], changedPaths: [] as string[], changedLinesTotal: 0};
  const result = await assess(c,ws,worker,contractSha256,summary).catch(() => blocked('REPAIR_ERROR'));
  await publish(attemptDir,'attempt.json',{
    schemaVersion:1, attempt:ctx.attempt, outcome:result.outcome,
    reasonCode:result.outcome === 'ok' ? null : result.reasonCode, worker, ...summary, contractSha256,
  });
  return result;
}
async function assess(c: RepairConfig, ws: Awaited<ReturnType<typeof createCandidateWorkspace>>,
  worker: Awaited<ReturnType<typeof runRepairWorker>>, contractSha256: string,
  summary: {violations: Violation[]; changedPaths: string[]; changedLinesTotal: number}) {
  const {attemptDir} = ws;
  if (worker.outcome === 'watchdog-killed') return blocked('WORKER_TIMEOUT');
  if (worker.outcome === 'spawn-failed') return blocked('WORKER_UNAVAILABLE');
  const decision = evaluatePatch(ws.baseline,await snapshotTree(ws.dir),c.policy);
  const assets = await verifyProtectedAssets(c.protectedAssets);
  summary.violations = [...decision.violations,...assets].map(({code,path}) => ({code,path}));
  summary.changedPaths = decision.changes.map(change => change.path);
  summary.changedLinesTotal = decision.changes.reduce((n,v) => n + v.addedLines + v.removedLines,0);
  if (assets.length || !decision.accepted) {
    const empty = !assets.length && decision.violations.length === 1 && decision.violations[0]?.code === 'EMPTY_PATCH';
    return failed(empty ? 'NO_CHANGE' : 'PATCH_POLICY_VIOLATION');
  }
  const post = await inspectFixture(attemptDir,'candidate');
  const identity = candidateIdentity({preTreeSha256:ws.preTreeSha256,postTreeSha256:post.treeSha256,
    patchSha256:computePatchSha256(decision.changes),changedPaths:summary.changedPaths});
  const smoke = await runTrustedCheck({...c.investigator,fixturesRoot:attemptDir,fixtureName:'candidate',restrictFs:true});
  if (smoke.outcome === 'blocked') return smoke;
  if (smoke.outcome === 'issue') return failed('SMOKE_CHECK_FAILED');
  await publish(attemptDir,'candidate.json',{identity,policy:decision,worker,smoke:smoke.outcome,nonAuthoritativeSmoke:true,
    contractSha256});
  await assertCandidateUnchanged(attemptDir,'candidate',identity);
  return {outcome:'ok' as const,candidateSha:identity.candidateSha};
}
export function createRepairStages(config: RepairConfig): Stages {
  return {
    ...createNightWatchStages(config.investigator),
    implement: ctx => repair(config,ctx).catch(() => blocked('REPAIR_ERROR')),
    verify: () => Promise.resolve(blocked('NOT_IMPLEMENTED_IN_M3')),
  };
}
