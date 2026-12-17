// Logic-only mutation harness (Cursor-authored, scratch). Usage: node mutate.mjs <repo> <mutants.json> <out.json>
// Copies <repo>/{src,test,package.json,tsconfig*.json} into a temp dir with node_modules symlinked,
// applies each mutant (exactly one textual occurrence required), runs the run-model unit tests, and records killed/survived.
import { cpSync, mkdtempSync, readFileSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [repo, mutantsFile, outFile, pattern = 'test/unit/run/*.test.ts'] = process.argv.slice(2);
const mutants = JSON.parse(readFileSync(mutantsFile, 'utf8'));
const work = mkdtempSync(join(tmpdir(), 'dawnops-mut-'));
for (const p of ['src', 'test', 'package.json', 'tsconfig.json']) cpSync(join(repo, p), join(work, p), { recursive: true });
symlinkSync(join(repo, 'node_modules'), join(work, 'node_modules'));

function runTests() {
  const r = spawnSync(process.execPath, ['--test', pattern], { cwd: work, encoding: 'utf8', timeout: 120_000 });
  return { status: r.status, timedOut: r.error?.code === 'ETIMEDOUT' };
}

const baseline = runTests();
if (baseline.status !== 0) { console.error('baseline not green', baseline); process.exit(2); }
const results = [];
for (const m of mutants) {
  const path = join(work, m.file);
  const original = readFileSync(path, 'utf8');
  const count = original.split(m.from).length - 1;
  if (count !== 1) { results.push({ id: m.id, name: m.name, result: `NOOP(matches=${count})` }); continue; }
  writeFileSync(path, original.replace(m.from, () => m.to));
  const r = runTests();
  writeFileSync(path, original);
  results.push({ id: m.id, name: m.name, result: r.timedOut ? 'KILLED(timeout)' : r.status === 0 ? 'SURVIVED' : 'KILLED' });
}
rmSync(work, { recursive: true, force: true });
writeFileSync(outFile, JSON.stringify(results, null, 2));
const tally = results.reduce((a, r) => { const k = r.result.startsWith('KILLED') ? 'killed' : r.result.startsWith('SURV') ? 'survived' : 'noop'; a[k] = (a[k] ?? 0) + 1; return a; }, {});
console.log(JSON.stringify(tally));
for (const r of results) if (!r.result.startsWith('KILLED')) console.log(r.result, r.id, r.name);
