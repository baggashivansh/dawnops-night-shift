import { resolve } from 'node:path';
import { demoId, realPrerequisites, runDemo } from '../demo/pipeline.ts';
import type { Context } from '../doctor/types.ts';
import { nextOccurrence, runScheduled } from '../schedule/schedule.ts';

export interface DemoDeps {
  prerequisites?: () => Promise<boolean>;
  runDemo?: typeof runDemo;
  write?: (text: string) => void;
}
function parse(args: string[], scheduled: boolean) {
  const seen = new Set<string>();
  let mode: 'real' | 'replay' = 'real';
  let out: string | undefined;
  let at = '';
  for (let i = 1; i < args.length; i++) {
    const flag = args[i];
    if (!flag || seen.has(flag)) return null;
    seen.add(flag);
    if (flag === (scheduled ? '--dry-run' : '--force')) continue;
    const value = args[++i];
    if (!value || value.startsWith('-')) return null;
    if (flag === '--out') out = value;
    else if (flag === '--mode' && (value === 'real' || value === 'replay')) mode = value;
    else if (scheduled && flag === '--at') at = value;
    else return null;
  }
  if (scheduled && !at) return null;
  return { mode, out, at, force: seen.has('--force'), dryRun: seen.has('--dry-run') };
}

function usage(scheduled: boolean) {
  const command = scheduled ? 'schedule --at HH:MM' : 'demo';
  const flag = scheduled ? '--dry-run' : '--force';
  return { code: 2, stdout: '', stderr: `Usage: dawnops ${command} [--mode real|replay] [--out DIR] [${flag}]\n` };
}
function finalBlock(result: Awaited<ReturnType<typeof runDemo>>) {
  const { mode, status, candidateSha, quality, paths, outDir } = result;
  const quoted = /^[\w./-]+$/.test(outDir) ? outDir : "'" + outDir.replaceAll("'", "'\\''") + "'";
  return [mode === 'real' ? 'REAL NIGHT WATCH' : 'DETERMINISTIC REPLAY', `Status: ${status}`,
    `Candidate: ${candidateSha?.slice(0,12) ?? 'none'}`, `Quality: ${quality}`, paths.controlCenter, paths.outHtml,
    `dawnops serve --dir ${quoted}`, ''].join('\n');
}

export async function demoCommand(args: string[], context: Context, deps: DemoDeps) {
  const scheduled = args[0] === 'schedule';
  const flags = parse(args,scheduled);
  if (!flags) return usage(scheduled);
  const { mode, out, at, force, dryRun } = flags;
  const now = context.clock();
  let target = now;
  try {
    if (scheduled) target = nextOccurrence(now,at);
  } catch {
    return usage(scheduled);
  }
  if (!dryRun && mode === 'real' && !await (deps.prerequisites ?? realPrerequisites)()) {
    return { code: 1, stdout: '', stderr: 'Real mode requires omega, tirion and Tirion auth/config directories; use --mode replay to replay the captured Tirion candidate\n' };
  }
  let stdout = '';
  function log(line: string) {
    if (deps.write) deps.write(line + '\n');
    else stdout += line + '\n';
  }
  const runId = demoId(target);
  const outDir = resolve(context.cwd,out ?? `.dawnops/demo/${runId}`);
  const options = { mode, runId, outDir, force, now: context.clock, log };
  const runner = deps.runDemo ?? runDemo;
  const result = scheduled ? await runScheduled({ ...options, at, dryRun, deps: { runDemo: runner } }) : await runner(options);
  if (!result) return { code: 0, stdout, stderr: '' };
  return { code: result.status === 'AWAITING_REVIEW' ? 0 : 1, stdout: stdout + finalBlock(result), stderr: '' };
}
