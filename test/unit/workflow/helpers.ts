import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import type { RunState } from '../../../src/run/state.ts';
import { CheckpointStore } from '../../../src/workflow/checkpoint.ts';
import { FileEffectStore } from '../../../src/workflow/effects.ts';
import { createStubStages, type Scenario } from '../../../src/workflow/stages.ts';
import { startRun } from '../../../src/workflow/workflow.ts';
import { id, now, temp } from '../ledger/helpers.ts';

export { id, temp, rejectsWith } from '../ledger/helpers.ts';
export const input = { runId: id, signal: { kind: 'stub', ref: 'stub:signal' }, maxAttempts: 2 };
export const actor = 'reviewer';
export const candidate = (attempt: number) => createHash('sha256').update(`stub-candidate:${id}:${String(attempt)}`).digest('hex').slice(0, 40);
export const effectsPath = (root: string) => join(root, 'effects.jsonl');
export const hints = (root: string) => join(root, 'checkpoints');
export const eventsPath = (root: string) => join(root, id, 'events.jsonl');
export const ledgerAt = (root: string) => FileLedger.open({ root, now });
export async function hint(root: string) {
  const files = await readdir(hints(root));
  assert.equal(files.length, 1);
  assert.ok(files[0]);
  return join(hints(root), files[0]);
}
export async function bytes(root: string) {
  const receipts = await readFile(effectsPath(root)).catch((error: unknown) => {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  });
  return [await readFile(eventsPath(root)), receipts];
}
export function lines(text: string) {
  assert.ok(text.endsWith('\n'));
  return text.slice(0, -1).split('\n').map(line => {
    const row: unknown = JSON.parse(line);
    assert.ok(row && typeof row === 'object' && 'key' in row && typeof row.key === 'string' && 'result' in row);
    assert.deepEqual(Object.keys(row).sort(), ['key', 'result']);
    return { key: row.key, result: row.result };
  });
}
export async function effects(root: string) {
  return lines(await readFile(effectsPath(root), 'utf8'));
}
export async function depsAt(root: string, scenario: Scenario = 'happy') {
  return { root, ledger: await ledgerAt(root), effects: await FileEffectStore.open(effectsPath(root)),
    checkpoints: await CheckpointStore.open(hints(root)), stages: createStubStages(scenario) };
}
export async function setup(t: TestContext, scenario: Scenario = 'happy') {
  return depsAt(await temp(t), scenario);
}
export async function started(t: TestContext, scenario: Scenario = 'happy') {
  const deps = await setup(t, scenario);
  const result = await startRun(deps, input);
  return { ...deps, result };
}
export function review(state: RunState) {
  assert.ok(state.verified);
  return { actor, ...state.verified };
}
