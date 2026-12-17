import type { Report } from './types.ts';

export function format(report: Report, json: boolean): string {
  if (json) return JSON.stringify(report);
  const groups = new Map<string, string[]>();
  for (const { category, id, summary, status } of report.checks) {
    const lines = groups.get(category) ?? [category];
    lines.push(`  [${status}] ${id}: ${summary}`);
    groups.set(category, lines);
  }
  return [...groups.values()].flat().join('\n');
}
