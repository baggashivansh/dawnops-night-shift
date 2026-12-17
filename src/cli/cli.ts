import { doctor } from '../doctor/run.ts';
import { format } from '../doctor/format.ts';
import type { Context } from '../doctor/types.ts';

export async function cli(args: string[], context: Context) {
  if (args[0] !== 'doctor' || args.length > 2 || (args.length === 2 && args[1] !== '--json')) {
    return { code: 2, stdout: '', stderr: 'Usage: dawnops doctor [--json]\n' };
  }
  const report = await doctor(context);
  return { code: report.ok ? 0 : 1, stdout: `${format(report, args.length === 2)}\n`, stderr: '' };
}
