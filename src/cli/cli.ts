import { serveCommand } from './serve.ts';
import { doctor } from '../doctor/run.ts';
import { format } from '../doctor/format.ts';
import type { Context } from '../doctor/types.ts';

import { demoCommand, type DemoDeps } from './demo.ts';

export async function cli(args: string[], context: Context, deps: DemoDeps = {}) {
  if (args[0] === 'serve') return serveCommand(args, context.cwd, deps.write);
  if (args[0] === 'demo' || args[0] === 'schedule') return demoCommand(args,context,deps);
  if (args[0] !== 'doctor' || args.length > 2 || (args.length === 2 && args[1] !== '--json')) {
    return { code: 2, stdout: '', stderr: 'Usage: dawnops doctor [--json]\n' };
  }
  const report = await doctor(context);
  return { code: report.ok ? 0 : 1, stdout: `${format(report, args.length === 2)}\n`, stderr: '' };
}
