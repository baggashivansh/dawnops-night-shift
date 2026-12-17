// Cursor-authored M2 demo/evidence runner (not product code, not Tirion output).
// Usage: node spikes/m2-demo/run-demo.ts <out-dir>
// Runs three independent DawnOps runs against copies of the synthetic fixtures with REAL ledger, effect store,
// checkpoint store, Omega workflow and the real investigator; writes sanitized JSON summaries.
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { FileLedger } from '../../src/ledger/ledger.ts';
import { createNightWatchStages } from '../../src/investigator/index.ts';
import { CheckpointStore } from '../../src/workflow/checkpoint.ts';
import { FileEffectStore } from '../../src/workflow/effects.ts';
import { startRun } from '../../src/workflow/workflow.ts';

const out = resolve(process.argv[2] ?? '');
if (!process.argv[2]) throw new Error('usage: run-demo.ts <out-dir>');
await mkdir(out, { recursive: true });
const repo = resolve(import.meta.dirname, '../..');
const scratch = await mkdtemp(join(tmpdir(), 'dawnops-m2-demo-'));
const fixturesRoot = join(scratch, 'fixtures');
await cp(join(repo, 'fixtures/checkout-regression'), join(fixturesRoot, 'checkout-regression'), { recursive: true });

async function scenario(label: string, runId: string, fixtureName: string, extra: { nodePath?: string; checkPath?: string; timeoutMs?: number }) {
  const root = join(scratch, label);
  const evidenceRoot = join(root, 'evidence');
  const t0 = Date.now();
  const deps = {
    ledger: await FileLedger.open({ root: join(root, 'ledger') }),
    effects: await FileEffectStore.open(join(root, 'effects.jsonl')),
    checkpoints: await CheckpointStore.open(join(root, 'checkpoints')),
    stages: createNightWatchStages({ fixturesRoot, fixtureName, evidenceRoot, now: () => new Date(), ...extra }),
    stopAt: 'PLANNED' as const,
  };
  const result = await startRun(deps, { runId, signal: { kind: 'night-watch', ref: `fixture:${fixtureName}` }, maxAttempts: 2 });
  const { events, state } = await deps.ledger.read(runId);
  const evidencePath = join(evidenceRoot, runId, 'investigation.json');
  const evidence = await readFile(evidencePath, 'utf8').then(text => JSON.parse(text) as unknown, () => null);
  const summary = {
    label, runId, fixtureName, wallMs: Date.now() - t0,
    finalStatus: state.status, terminal: state.terminal, halted: result.halted,
    omega: result.omega, terminalReasonCode: state.terminalReasonCode, blocked: state.blocked,
    eventSequence: events.map(e => ({ sequence: e.sequence, type: e.type, eventId: e.eventId, timestamp: e.timestamp, payload: e.payload })),
    effectReceiptKeys: (await readFile(join(root, 'effects.jsonl'), 'utf8').catch(() => '')).split('\n').filter(Boolean).map(l => (JSON.parse(l) as { key: string }).key),
    investigationEvidence: evidence,
  };
  await writeFile(join(out, `${label}.json`), JSON.stringify(summary, null, 2) + '\n');
  return summary;
}

const a = await scenario('run-a-broken', 'run-a-broken', 'checkout-regression/broken', {});
const b = await scenario('run-b-clean', 'run-b-clean', 'checkout-regression/clean', {});
const hang = join(scratch, 'hang-check.mjs');
await writeFile(hang, 'setInterval(() => {}, 1000);\n');
const c = await scenario('run-c-blocked-timeout', 'run-c-blocked-timeout', 'checkout-regression/broken', { checkPath: hang, timeoutMs: 500 });
const d = await scenario('run-d-blocked-no-runtime', 'run-d-blocked-no-runtime', 'checkout-regression/broken', { nodePath: join(scratch, 'no-such-node') });
for (const s of [a, b, c, d]) console.log(`${s.label}: ${s.finalStatus} [${s.eventSequence.map(e => e.type).join(' > ')}] ${s.blocked ? s.blocked.reasonCode : ''}`);
await rm(scratch, { recursive: true, force: true });
