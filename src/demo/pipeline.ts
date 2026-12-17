import { constants } from 'node:fs';
import { access, cp, lstat, mkdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { inspectFixture } from '../investigator/fixture.ts';
import { FileLedger } from '../ledger/ledger.ts';
import { isRunId } from '../run/events.ts';
import { createVerifiedStages, pinChecks } from '../verify/index.ts';
import { CheckpointStore } from '../workflow/checkpoint.ts';
import { FileEffectStore } from '../workflow/effects.ts';
import type { Stages } from '../workflow/stages.ts';
import { startRun } from '../workflow/workflow.ts';
import { missing } from './quality.ts';
import { fixtureName, json, refreshArtifacts, repository, type RefreshOptions } from './refresh.ts';

export interface DemoOptions extends RefreshOptions {
  mode: 'real' | 'replay';
  runId?: string;
  force?: boolean;
  workerDeadlineMs?: number;
  now?: () => Date;
  log?: (line: string) => void;
}
export function demoId(date: Date) {
  return 'night-watch-' + date.toISOString().replace(/\D/g,'').slice(0,14);
}
const signature = 'DawnOps demo v1\n';
async function output(path: string, force = false) {
  const dir = resolve(path);
  const marker = join(dir,'.dawnops-demo');
  const existing = await lstat(dir).catch((error: unknown) => {
    if (missing(error)) return null;
    throw error;
  });
  if (existing) {
    if (!force || !existing.isDirectory() || !(await lstat(marker).catch(() => null))?.isFile()
      || await readFile(marker,'utf8') !== signature) throw new Error('DEMO_OUT_EXISTS');
    for (const file of ['state','run','quality-gate.json','morning-report.html','report-data.json','control-center.html','control-data.json']) {
      await rm(join(dir,file),{ recursive: true, force: true });
    }
  } else {
    await mkdir(dirname(dir),{ recursive: true, mode: 0o700 });
    await mkdir(dir,{ mode: 0o700 });
    await writeFile(marker,signature,{ flag: 'wx', mode: 0o600 });
  }
  return realpath(dir);
}

function realPaths() {
  const home = homedir();
  return { hostTirionDir: join(home,'.tirion'),
    pathEnv: [dirname(process.execPath),'/opt/homebrew/bin',join(home,'.local/bin'),'/usr/bin','/bin'].join(':') };
}
export async function realPrerequisites() {
  const { hostTirionDir, pathEnv } = realPaths();
  for (const name of ['auth/accounts/openai_codex','config']) {
    if (!(await stat(join(hostTirionDir,name)).catch(() => null))?.isDirectory()) return false;
  }
  for (const command of ['omega','tirion']) {
    const found = await Promise.all(pathEnv.split(':').map(async dir => {
      const file = join(dir,command);
      if (!(await stat(file).catch(() => null))?.isFile()) return false;
      return access(file,constants.X_OK).then(() => true,() => false);
    }));
    if (!found.includes(true)) return false;
  }
  return true;
}

async function workerPaths(mode: DemoOptions['mode'], root: string) {
  if (mode === 'real') return realPaths();
  const hostTirionDir = join(root,'replay-host');
  for (const name of ['auth/accounts/openai_codex','config']) {
    await mkdir(join(hostTirionDir,name),{ recursive: true, mode: 0o700 });
  }
  return { hostTirionDir, pathEnv: dirname(process.execPath), omegaPath: join(repository,'src/demo/replay-omega.ts') };
}

function progress(stages: Stages, log: (stage: string) => void): Stages {
  function wrap<T, U>(name: string, stage: (ctx: T) => Promise<U>) {
    return (ctx: T) => {
      log(name);
      return stage(ctx);
    };
  }
  return {
    investigate: wrap('investigate',ctx => stages.investigate(ctx)),
    plan: wrap('plan',ctx => stages.plan(ctx)),
    implement: wrap('implement',ctx => stages.implement(ctx)),
    verify: wrap('verify',ctx => stages.verify(ctx))
  };
}

export async function runDemo(options: DemoOptions) {
  const { mode, now = () => new Date(), repoRoot = repository } = options;
  const runId = options.runId ?? demoId(now());
  if (!isRunId(runId)) throw new Error('INVALID_RUN_ID');
  if (mode === 'real' && !await realPrerequisites()) throw new Error('REAL_PREREQUISITES_MISSING');
  const start = performance.now();
  const elapsed = () => Math.round(performance.now() - start);
  const log = (stage: string) => options.log?.(`${stage} ${String(elapsed())} ms`);
  const outDir = await output(options.outDir,options.force);
  const root = join(outDir,'state');
  const fixturesRoot = join(root,'fixtures');
  const workRoot = join(root,'work');
  const verifyRoot = join(root,'verify');
  const evidenceRoot = join(root,'evidence');
  log('prepare');
  await mkdir(root,{ mode: 0o700 });
  await cp(join(repoRoot,'fixtures/checkout-regression'),join(fixturesRoot,'checkout-regression'),{ recursive: true });
  const fixture = await inspectFixture(fixturesRoot,fixtureName);
  const checks = pinChecks();
  const investigator = { fixturesRoot, fixtureName, evidenceRoot, now };
  const stages = createVerifiedStages({ investigator, workRoot, evidenceRoot, now,
    worker: { ...await workerPaths(mode,root), deadlineMs: options.workerDeadlineMs ?? 900000, now },
    protectedAssets: [
      { kind: 'tree', root: fixturesRoot, path: fixtureName, sha256: fixture.treeSha256 },
      { kind: 'file', path: checks.regression.path, sha256: checks.regression.sha256 },
      { kind: 'file', path: checks.suite.path, sha256: checks.suite.sha256 }
    ]
  },{ authoritative: { fixturesRoot, fixtureName }, workRoot, verifyRoot, evidenceRoot, checks, now });
  const ledger = await FileLedger.open({ root: join(root,'ledger'), now });
  const effects = await FileEffectStore.open(join(root,'effects.jsonl'));
  const checkpoints = await CheckpointStore.open(join(root,'checkpoints'));
  const startedAt = now().toISOString();
  const { halted, omega } = await startRun({ ledger, effects, checkpoints, stages: progress(stages,log) },
    { runId, signal: { kind: 'night-watch', ref: `fixture:${fixtureName}` }, maxAttempts: 2 });
  const pin = ({checkId,sha256}: typeof checks.regression) => ({checkId,sha256});
  await json(join(root,'run.json'),{ runId, fixtureName, startedAt, endedAt: now().toISOString(), wallMs: elapsed(),
    authoritativeFixtureTreeSha256: fixture.treeSha256, halted, omega,
    checks: { regression: pin(checks.regression), suite: pin(checks.suite) } });
  log('refresh');
  return { mode, ...await refreshArtifacts({ ...options, outDir }) };
}
