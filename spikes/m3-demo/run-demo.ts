// Cursor-authored M3 demo/evidence runner (not product code, not Tirion output).
// Usage: node spikes/m3-demo/run-demo.ts <out-dir> [worker-deadline-ms]
// Runs ONE real DawnOps night-watch run over a copy of the synthetic broken fixture with the REAL ledger, effect
// store, checkpoint store, Omega workflow, M2 investigator and the M3 repair stage, which launches the REAL
// Omega -> Tirion worker in an isolated candidate workspace. Stops at VERIFYING. Writes sanitized artifacts.
// Launch it under spikes/omega-tirion/watchdog.py: this is an independent outer wall-clock control.
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { FileLedger } from '../../src/ledger/ledger.ts';
import { inspectFixture } from '../../src/investigator/fixture.ts';
import { CheckpointStore } from '../../src/workflow/checkpoint.ts';
import { FileEffectStore } from '../../src/workflow/effects.ts';
import { startRun } from '../../src/workflow/workflow.ts';
import { createRepairStages } from '../../src/repair/stage.ts';

const out = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('usage: run-demo.ts <out-dir> [worker-deadline-ms]');
const deadlineMs = Number(process.argv[3] ?? 900_000);
await mkdir(out, { recursive: true });
const repo = resolve(import.meta.dirname, '../..');
const scratch = await mkdtemp(join(tmpdir(), 'dawnops-m3-demo-'));
const fixturesRoot = join(scratch, 'fixtures');
await cp(join(repo, 'fixtures/checkout-regression'), join(fixturesRoot, 'checkout-regression'), { recursive: true });
const checkPath = join(repo, 'src/investigator/checks/checkout-total.ts');
const sha = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');
const fixtureName = 'checkout-regression/broken';
const fixture = await inspectFixture(fixturesRoot, fixtureName);

const runId = 'm3-repair-demo';
const root = join(scratch, 'run');
const evidenceRoot = join(root, 'evidence');
const workRoot = join(root, 'work');
const investigator = { fixturesRoot, fixtureName, evidenceRoot, now: () => new Date() };
const stages = createRepairStages({
  investigator,
  workRoot,
  evidenceRoot,
  worker: {
    hostTirionDir: join(homedir(), '.tirion'),
    pathEnv: [dirname(process.execPath), '/opt/homebrew/bin', join(homedir(), '.local/bin'), '/usr/bin', '/bin'].join(':'),
    deadlineMs,
    now: () => new Date(),
  },
  protectedAssets: [
    { kind: 'tree', root: fixturesRoot, path: fixtureName, sha256: fixture.treeSha256 },
    { kind: 'file', path: checkPath, sha256: await sha(checkPath) },
  ],
  now: () => new Date(),
});
const deps = {
  ledger: await FileLedger.open({ root: join(root, 'ledger') }),
  effects: await FileEffectStore.open(join(root, 'effects.jsonl')),
  checkpoints: await CheckpointStore.open(join(root, 'checkpoints')),
  stages,
  stopAt: 'VERIFYING' as const,
};
const t0 = Date.now();
const startedAt = new Date().toISOString();
const result = await startRun(deps, { runId, signal: { kind: 'night-watch', ref: `fixture:${fixtureName}` }, maxAttempts: 2 });
const { events, state } = await deps.ledger.read(runId);
const attemptsDir = join(workRoot, runId);
const summary = {
  runId, fixtureName, startedAt, endedAt: new Date().toISOString(), wallMs: Date.now() - t0,
  authoritativeFixtureTreeSha256: fixture.treeSha256,
  finalStatus: state.status, terminal: state.terminal, halted: result.halted, omega: result.omega,
  candidate: state.candidate ?? null, blocked: state.blocked,
  eventSequence: events.map(e => ({ sequence: e.sequence, type: e.type, eventId: e.eventId, timestamp: e.timestamp, payload: e.payload })),
  effectReceiptKeys: (await readFile(join(root, 'effects.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(l => (JSON.parse(l) as { key: string }).key),
};
await writeFile(join(out, 'run-summary.json'), JSON.stringify(summary, null, 2) + '\n');
await cp(join(evidenceRoot, runId, 'investigation.json'), join(out, 'investigation.json')).catch(() => undefined);
for (const attempt of [1, 2]) {
  const dir = join(attemptsDir, `attempt-${String(attempt)}`);
  const dest = join(out, `attempt-${String(attempt)}`);
  const copy = async (name: string, as = name) => cp(join(dir, name), join(dest, as), { recursive: true }).catch(() => undefined);
  await mkdir(dest, { recursive: true });
  await copy('task.md');
  await copy('candidate.json');
  await copy('candidate/src', 'candidate-src');
}
console.log(`final=${state.status} halted=${String(result.halted)} events=[${events.map(e => e.type).join(' > ')}]`);
await rm(scratch, { recursive: true, force: true });
