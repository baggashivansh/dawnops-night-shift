import type { Check, Context, Status } from './types.ts';

type Outcome = [Status, string];
export interface Probe {
  id: string;
  file: string;
  args: string[];
  evaluate: (stdout: string, stderr: string) => Outcome;
  onExit?: (code: number, stdout: string) => Outcome;
}

export async function probe(context: Context, spec: Probe): Promise<Check> {
  const { id, file, args } = spec;
  const category = id.split('.')[0] ?? id;
  const failure = category === 'github' || category === 'vortex' ? 'warn' : 'fail';
  const check = ([status, summary]: Outcome): Check => ({ id, category, status, summary });
  try {
    const result = await context.runner.run(file, args, { cwd: context.cwd });
    if (result.timedOut) return check(['unknown', 'timed out']);
    if (result.spawnError === 'ENOENT') return check([failure, 'not installed']);
    if (result.spawnError !== undefined || result.exitCode === null || result.exitCode < 0) {
      return check(['unknown', 'probe unavailable']);
    }
    if (result.exitCode !== 0) {
      return check(spec.onExit?.(result.exitCode, result.stdout) ?? [failure, 'command failed']);
    }
    return check(spec.evaluate(result.stdout, result.stderr));
  } catch {
    return check(['unknown', 'probe error']);
  }
}
