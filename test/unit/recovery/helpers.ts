import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Boundary } from '../../../src/workflow/hooks.ts';
import type { Scenario } from '../../../src/workflow/stages.ts';
import { effects, id, ledgerAt, temp } from '../workflow/helpers.ts';

const worker = fileURLToPath(new URL('./fixtures/worker.ts', import.meta.url));
type Control = '' | 'naive' | 'blind' | 'kill-approved';
export async function child(root: string, mode: 'start' | 'resume' | 'approve' | 'reject', scenario: Scenario,
  arg = '', step = '', control: Control = '') {
  const proc = spawn(process.execPath, [worker, root, mode, scenario, arg, step, control],
    { env: {}, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  let errors = '';
  proc.stdout.setEncoding('utf8').on('data', (chunk: string) => { output += chunk; });
  proc.stderr.setEncoding('utf8').on('data', (chunk: string) => { errors += chunk; });
  let expired = false;
  const timer = setTimeout(() => { expired = true; proc.kill('SIGKILL'); }, 10000);
  try { await once(proc, 'close'); } finally { clearTimeout(timer); }
  assert.equal(expired, false, 'worker deadline exceeded');
  if ((mode === 'start' && arg) || control === 'kill-approved') {
    assert.equal(proc.signalCode, 'SIGKILL', errors || 'worker missed kill boundary');
    assert.equal(proc.exitCode, null);
    return;
  }
  assert.equal(proc.signalCode, null);
  assert.equal(proc.exitCode, 0, errors);
  if (mode === 'approve' || mode === 'reject') return;
  const outcome: unknown = JSON.parse(output);
  assert.ok(outcome && typeof outcome === 'object' && 'state' in outcome && 'omega' in outcome);
  assert.ok(outcome.omega && typeof outcome.omega === 'object' && 'resumedFromCheckpoint' in outcome.omega);
  const ledger = await ledgerAt(control === 'blind' && mode === 'resume' ? join(root, 'empty-ledger') : root);
  assert.deepEqual(outcome.state, (await ledger.read(id)).state);
  return outcome.omega.resumedFromCheckpoint;
}
export async function crash(t: TestContext, scenario: Scenario, boundary: Boundary, step: string, control: Control = '') {
  const root = await temp(t);
  await child(root, 'start', scenario, boundary, step, control);
  return root;
}
export async function snapshot(root: string) {
  const ledger = await ledgerAt(root);
  const { events, state } = await ledger.read(id);
  assert.ok(!(await readdir(join(root, id))).includes('events.lock'));
  const receipts = await effects(root);
  assert.equal(new Set(receipts.map(e => e.key)).size, receipts.length);
  return { events: events.map(({ type, eventId, payload }) => ({ type, eventId, payload })), receipts, state };
}
export async function golden(t: TestContext, scenario: Scenario) {
  const root = await temp(t);
  assert.equal(await child(root, 'start', scenario), false);
  return snapshot(root);
}
