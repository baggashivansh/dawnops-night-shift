// Cursor-authored M4 canonical-run runner (not product code, not Tirion output).
// Usage: node spikes/m4-demo/run-canonical.ts <out-dir> [worker-deadline-ms]
// ONE real DawnOps run over a copy of the synthetic broken fixture: real ledger, effect store, checkpoint store,
// Omega workflow, M2 investigator, M3 repair stage (real Omega -> Tirion worker), M4 independent verifier.
// No stopAt: the run continues to AWAITING_REVIEW and stops there. It NEVER approves anything.
// Launch under spikes/omega-tirion/watchdog.py (independent outer wall-clock control).
import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { inspectFixture } from '../../src/investigator/fixture.ts';
import { FileLedger } from '../../src/ledger/ledger.ts';
import { createVerifiedStages, pinChecks } from '../../src/verify/index.ts';
import { buildMorningSummary, loadMorningSummaryInputs } from '../../src/summary/morning.ts';
import { CheckpointStore } from '../../src/workflow/checkpoint.ts';
import { FileEffectStore } from '../../src/workflow/effects.ts';
import { startRun } from '../../src/workflow/workflow.ts';

const out = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('usage: run-canonical.ts <out-dir> [worker-deadline-ms]');
const deadlineMs = Number(process.argv[3] ?? 900_000);
await mkdir(out, { recursive: true });
const repo = resolve(import.meta.dirname, '../..');
const scratch = await realpath(await mkdtemp(join(tmpdir(), 'dawnops-m4-canonical-')));
const fixturesRoot = join(scratch, 'fixtures');
await cp(join(repo, 'fixtures/checkout-regression'), join(fixturesRoot, 'checkout-regression'), { recursive: true });
const sha = async (path: string) => createHash('sha256').update(await readFile(path)).digest('hex');
const fixtureName = 'checkout-regression/broken';
const fixture = await inspectFixture(fixturesRoot, fixtureName);
const pins = pinChecks();

const runId = 'm4-night-watch-canonical';
const root = join(scratch, 'run');
const evidenceRoot = join(root, 'evidence');
const workRoot = join(root, 'work');
const verifyRoot = join(root, 'verify');
const investigator = { fixturesRoot, fixtureName, evidenceRoot, now: () => new Date() };
const stages = createVerifiedStages(
  {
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
      { kind: 'file', path: pins.regression.path, sha256: pins.regression.sha256 },
      { kind: 'file', path: pins.suite.path, sha256: pins.suite.sha256 },
    ],
    now: () => new Date(),
  },
  { authoritative: { fixturesRoot, fixtureName }, workRoot, verifyRoot, evidenceRoot, now: () => new Date() },
);
const ledger = await FileLedger.open({ root: join(root, 'ledger') });
const deps = {
  ledger,
  effects: await FileEffectStore.open(join(root, 'effects.jsonl')),
  checkpoints: await CheckpointStore.open(join(root, 'checkpoints')),
  stages,
};
const t0 = Date.now();
const startedAt = new Date().toISOString();
const result = await startRun(deps, { runId, signal: { kind: 'night-watch', ref: `fixture:${fixtureName}` }, maxAttempts: 2 });
const { events, state } = await ledger.read(runId);
const summary = {
  runId, fixtureName, startedAt, endedAt: new Date().toISOString(), wallMs: Date.now() - t0,
  authoritativeFixtureTreeSha256: fixture.treeSha256,
  checks: { regression: { checkId: pins.regression.checkId, sha256: pins.regression.sha256 }, suite: { checkId: pins.suite.checkId, sha256: pins.suite.sha256 } },
  finalStatus: state.status, terminal: state.terminal, halted: result.halted, omega: result.omega,
  candidate: state.candidate ?? null, verified: state.verified ?? null, blocked: state.blocked,
  eventSequence: events.map(e => ({ sequence: e.sequence, type: e.type, eventId: e.eventId, timestamp: e.timestamp, payload: e.payload })),
  effectReceiptKeys: (await readFile(join(root, 'effects.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(l => (JSON.parse(l) as { key: string }).key),
};
await writeFile(join(out, 'run-summary.json'), JSON.stringify(summary, null, 2) + '\n');
await cp(join(evidenceRoot, runId, 'investigation.json'), join(out, 'investigation.json')).catch(() => undefined);
const attemptNumber = state.candidate?.attempt ?? 1;
const name = `attempt-${String(attemptNumber)}`;
const copy = async (from: string, to: string) => cp(from, to, { recursive: true }).catch(() => undefined);
await mkdir(join(out, name), { recursive: true });
for (const file of ['task.md', 'candidate.json', 'attempt.json']) await copy(join(workRoot, runId, name, file), join(out, name, file));
await copy(join(workRoot, runId, name, 'candidate/src'), join(out, name, 'candidate-src'));
await copy(join(verifyRoot, runId, name, 'verification.json'), join(out, 'verification.json'));
const inputs = await loadMorningSummaryInputs({ ledger, runId, evidenceRoot, workRoot, verifyRoot, attempt: attemptNumber });
await writeFile(join(out, 'morning-summary.json'), JSON.stringify(buildMorningSummary(inputs), null, 2) + '\n');
console.log(`final=${state.status} halted=${String(result.halted)} events=[${events.map(e => e.type).join(' > ')}]`);
await rm(scratch, { recursive: true, force: true });
