import { supportedNode } from './parse.ts';
import { probe } from './probe.ts';
import { tools } from './tools.ts';
import { workspace } from './workspace.ts';
import type { Check, Context, Report } from './types.ts';

export async function doctor(context: Context): Promise<Report> {
  const { nodeVersion, env } = context;
  const checks: Check[] = [{
    id: 'node.version', category: 'node', status: supportedNode(nodeVersion) ? 'ok' : 'fail',
    summary: /^v?\d+\.\d+\.\d+$/u.test(nodeVersion) ? nodeVersion : 'invalid version',
  }];
  for (const spec of [...tools, ...workspace]) checks.push(await probe(context, spec));
  for (const key of ['SONAR_TOKEN', 'SONAR_ORGANIZATION', 'SONAR_PROJECT_KEY']) {
    const present = Object.hasOwn(env, key) && Boolean(env[key]?.trim());
    checks.push({ id: `sonar.${key}`, category: 'sonar', status: present ? 'ok' : 'warn',
      summary: present ? 'set' : 'not set' });
  }
  const summary = { ok: 0, warn: 0, fail: 0, unknown: 0 };
  for (const check of checks) summary[check.status]++;
  return { schemaVersion: 1, generatedAt: context.clock().toISOString(),
    ok: summary.fail === 0 && summary.unknown === 0, summary, checks };
}
