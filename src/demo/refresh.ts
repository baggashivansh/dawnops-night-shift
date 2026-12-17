import { lstat, mkdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { generateControlCenter } from '../control/generate.ts';
import { FileLedger } from '../ledger/ledger.ts';
import { generateReport } from '../report/generate.ts';
import { isRunId } from '../run/events.ts';
import { buildMorningSummary, loadMorningSummaryInputs } from '../summary/morning.ts';
import { missing, qualityGate } from './quality.ts';

export const repository = resolve(import.meta.dirname,'../..');
export const fixtureName = 'checkout-regression/broken';
export interface RefreshOptions { outDir: string; repoRoot?: string; qualityInputsPath?: string }

export function json(file: string, value: unknown) {
  return writeFile(file,JSON.stringify(value,null,2) + '\n',{ flag: 'wx', mode: 0o600 });
}

async function copy(source: string, target: string) {
  try {
    if (!(await lstat(source)).isFile() || await realpath(source) !== source) return;
    await mkdir(dirname(target),{ recursive: true, mode: 0o700 });
    await writeFile(target,await readFile(source),{ flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (!missing(error)) throw error;
  }
}

async function bundle(root: string, runDir: string, runId: string, attempts: number) {
  const evidenceRoot = join(root,'evidence');
  const workRoot = join(root,'work');
  const verifyRoot = join(root,'verify');
  await copy(join(evidenceRoot,runId,'investigation.json'),join(runDir,'investigation.json'));
  for (let i = 1; i <= attempts; i++) {
    const name = 'attempt-' + String(i);
    const dir = join(workRoot,runId,name);
    const target = join(runDir,name);
    for (const file of ['task.md','candidate.json','attempt.json']) await copy(join(dir,file),join(target,file));
    await copy(join(dir,'candidate/src/checkout.ts'),join(target,'candidate-src/checkout.ts.txt'));
    if (i === attempts) await copy(join(verifyRoot,runId,name,'verification.json'),join(runDir,'verification.json'));
  }
  return { evidenceRoot, workRoot, verifyRoot };
}

function pathsFor(outDir: string) {
  return { outDir, runDir: join(outDir,'run'), qualityPath: join(outDir,'quality-gate.json'),
    outHtml: join(outDir,'morning-report.html'), outData: join(outDir,'report-data.json'),
    controlCenter: join(outDir,'control-center.html'), controlData: join(outDir,'control-data.json') };
}

async function effectKeys(root: string) {
  const text = await readFile(join(root,'effects.jsonl'),'utf8').catch((error: unknown) => {
    if (missing(error)) return '';
    throw error;
  });
  return text.split('\n').filter(Boolean).map(line => (JSON.parse(line) as { key: string }).key);
}

export async function refreshArtifacts(options: RefreshOptions) {
  const outDir = await realpath(options.outDir);
  const repo = await realpath(options.repoRoot ?? repository);
  const root = join(outDir,'state');
  const meta = JSON.parse(await readFile(join(root,'run.json'),'utf8')) as { runId: string; wallMs: number };
  const { runId, wallMs } = meta;
  if (!isRunId(runId)) throw new Error('INVALID_RUN_ID');
  const ledger = await FileLedger.open({ root: join(root,'ledger') });
  const { events, state } = await ledger.read(runId);
  const paths = pathsFor(outDir);
  const { runDir, qualityPath } = paths;
  await rm(runDir,{ recursive: true, force: true });
  await mkdir(runDir,{ mode: 0o700 });
  const sources = await bundle(root,runDir,runId,state.attemptsStarted);
  await json(join(runDir,'run-summary.json'),{
    ...meta, finalStatus: state.status, terminal: state.terminal, candidate: state.candidate ?? null,
    verified: state.verified ?? null, blocked: state.blocked,
    eventSequence: events.map(({sequence,type,eventId,timestamp,payload}) => ({sequence,type,eventId,timestamp,payload})),
    effectReceiptKeys: await effectKeys(root)
  });
  const result = { runId, outDir, status: state.status, wallMs, candidateSha: state.candidate?.sha ?? null, paths };
  const inputs = await loadMorningSummaryInputs({ ledger, runId, ...sources, attempt: state.attemptsStarted || 1 })
    .catch((error: unknown) => {
      if (state.verified) throw error;
      return null;
    });
  if (!inputs) return { ...result, quality: 'BLOCKED' as const };
  const summary = buildMorningSummary(inputs);
  await json(join(runDir,'morning-summary.json'),summary);
  const gate = await qualityGate(repo,summary,options.qualityInputsPath);
  await rm(qualityPath,{ force: true });
  await json(qualityPath,gate);
  if (inputs.candidate && inputs.verification) {
    await generateReport(paths);
    await generateControlCenter({ ...paths, negativeControlsPath: join(repo,'evidence/m4/negative-controls/m4-negative-controls.json') });
  }
  return { ...result, quality: gate.overall };
}
