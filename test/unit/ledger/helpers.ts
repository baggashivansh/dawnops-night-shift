import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { LedgerError, type LedgerErrorCode } from '../../../src/ledger/errors.ts';
import { FileLedger, type EventDraft } from '../../../src/ledger/ledger.ts';
import { HUMAN_EVENT_TYPES, type EventType, type RunErrorCode } from '../../../src/run/events.ts';
import { event, paths, timestamp } from '../run/helpers.ts';

export const id = 'run-0001';
export const now = () => new Date(timestamp);
export const line = (value: unknown) => JSON.stringify(value) + '\n';
export function draft(type: EventType, sequence = 100, patch: Record<string, unknown> = {}): EventDraft {
  const { eventId, payload } = event(type, sequence, patch);
  return { type, eventId, payload };
}
export function append(ledger: FileLedger, item: EventDraft) {
  return HUMAN_EVENT_TYPES.has(item.type) ? ledger.appendHuman(id, item) : ledger.appendMachine(id, item);
}
export async function temp(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'ledger-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
export async function setup(t: TestContext, path: readonly EventType[] = paths.QUEUED) {
  const root = await temp(t);
  const dir = join(root, id);
  const ledger = await FileLedger.open({ root, now, lockTimeoutMs: 80, lockPollMs: 4, unparsableLockStaleMs: 5000 });
  for (const [i, type] of path.entries()) await append(ledger, draft(type, i + 1));
  return { ledger, root, dir, file: join(dir, 'events.jsonl'), lock: join(dir, 'events.lock') };
}
function check(code: LedgerErrorCode, runCode?: RunErrorCode, number?: number, forbidden?: string) {
  return (error: unknown) => {
    assert.ok(error instanceof LedgerError);
    assert.equal(error.code, code);
    if (runCode !== undefined) assert.equal(error.runErrorCode, runCode);
    if (number !== undefined) assert.equal(error.line, number);
    if (forbidden !== undefined) assert.ok(!error.message.includes(forbidden));
    return true;
  };
}
export function rejectsWith(factory: () => Promise<unknown>, code: LedgerErrorCode, runCode?: RunErrorCode, forbidden?: string) {
  return assert.rejects(factory, check(code, runCode, undefined, forbidden));
}
export function throwsWith(fn: () => unknown, code: LedgerErrorCode, number?: number, runCode?: RunErrorCode, forbidden?: string) {
  assert.throws(fn, check(code, runCode, number, forbidden));
}
