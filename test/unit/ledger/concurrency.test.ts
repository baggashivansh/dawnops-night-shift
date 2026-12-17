import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile, readdir, utimes, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { test, type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseLedger } from '../../../src/ledger/jsonl.ts';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import { replay } from '../../../src/run/state.ts';
import { append, draft, id, now, rejectsWith, setup } from './helpers.ts';

const next = draft('INVESTIGATION_STARTED', 2);
const token = 'a'.repeat(32);
await test('release lock on success, rejection and recovery', async t => {
  const { ledger, dir } = await setup(t);
  assert.deepEqual(await readdir(dir), ['events.jsonl']);
  await rejectsWith(() => append(ledger, draft('RUN_CREATED')), 'EVENT_REJECTED', 'ILLEGAL_TRANSITION');
  assert.deepEqual(await readdir(dir), ['events.jsonl']);
  await ledger.recover(id);
  assert.deepEqual(await readdir(dir), ['events.jsonl']);
});
await test('live owner prevents writes and recovery but not reads', async t => {
  const { ledger, lock } = await setup(t);
  const content = JSON.stringify({ pid: process.pid, token });
  await writeFile(lock, content, { mode: 0o600 });
  const started = performance.now();
  await rejectsWith(() => append(ledger, next), 'LOCKED');
  assert.ok(performance.now() - started >= 75);
  await rejectsWith(() => ledger.recover(id), 'LOCKED');
  assert.equal((await ledger.read(id)).state.status, 'QUEUED');
  assert.equal(await readFile(lock, 'utf8'), content);
});
await test('take over lock of exited process', async t => {
  const { ledger, lock, dir } = await setup(t);
  const child = spawn(process.execPath, ['-e', 'process.exit(0)']);
  await once(child, 'close');
  assert.equal(child.exitCode, 0);
  assert.ok(child.pid);
  await writeFile(lock, JSON.stringify({ pid: child.pid, token }), { mode: 0o600 });
  assert.equal((await append(ledger, next)).event.sequence, 2);
  assert.deepEqual(await readdir(dir), ['events.jsonl']);
});
for (const content of ['', '{bad']) {
  await test('respect fresh then reclaim old incomplete lock: ' + content, async t => {
    const { ledger, lock, dir } = await setup(t);
    await writeFile(lock, content, { mode: 0o600 });
    await rejectsWith(() => append(ledger, next), 'LOCKED');
    assert.equal(await readFile(lock, 'utf8'), content);
    const old = new Date(Date.now() - 10000);
    await utimes(lock, old, old);
    assert.equal((await append(ledger, next)).event.sequence, 2);
    assert.deepEqual(await readdir(dir), ['events.jsonl']);
  });
}

function worker(t: TestContext, root: string, mode: 'race' | 'crash') {
  const script = fileURLToPath(new URL('./fixtures/append-child.ts', import.meta.url));
  const child = spawn(process.execPath, [script, root, mode], { timeout: 8000 });
  const closed = once(child, 'close');
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await closed;
  });
  const lines = createInterface({ input: child.stdout });
  const receipts: string[] = [];
  let killed = false;
  lines.on('line', (value: string) => {
    if (value === 'ready' || killed) return;
    receipts.push(value);
    if (mode === 'crash' && receipts.length === 10) killed = child.kill('SIGKILL');
  });
  const ready = Promise.race([once(lines, 'line'), closed]).then(([message]) => {
    assert.equal(message, 'ready');
  });
  return { child, ready, closed, receipts };
}
await test('two synchronized processes retry the same 41 keys', async t => {
  const { ledger, root, dir, file } = await setup(t, []);
  const workers = [worker(t, root, 'race'), worker(t, root, 'race')];
  await Promise.all(workers.map(w => w.ready));
  for (const w of workers) w.child.stdin.end('go');
  await Promise.all(workers.map(w => w.closed));
  const parsed = parseLedger(await readFile(file), id);
  assert.equal(parsed.tornTail, null);
  const expected = Array.from({ length: 41 }, (_, i) => i + 1);
  assert.deepEqual(parsed.events.map(e => e.sequence), expected);
  const ids = expected.map(i => 'id-' + String(i));
  assert.deepEqual(parsed.events.map(e => e.eventId), ids);
  for (const w of workers) {
    assert.equal(w.child.exitCode, 0);
    assert.deepEqual(w.receipts, ids);
  }
  assert.deepEqual((await ledger.read(id)).state, replay(parsed.events));
  assert.deepEqual(await readdir(dir), ['events.jsonl']);
});
await test('SIGKILL preserves all acknowledged events and permits continued writing', async t => {
  const { root, file, dir } = await setup(t, []);
  const ledger = await FileLedger.open({ root, now, unparsableLockStaleMs: 20, lockPollMs: 4 });
  const w = worker(t, root, 'crash');
  await w.ready;
  w.child.stdin.end('go');
  await w.closed;
  assert.equal(w.child.signalCode, 'SIGKILL');
  assert.equal(w.receipts.length, 10);
  const parsed = parseLedger(await readFile(file), id);
  assert.deepEqual(parsed.events.slice(0, 10).map(e => e.eventId), w.receipts);
  assert.deepEqual(await ledger.recover(id), { truncatedBytes: parsed.tornTail?.bytes ?? 0 });
  const state = replay(parsed.events);
  assert.deepEqual(await ledger.read(id), { events: parsed.events, state });
  const sequence = state.lastSequence + 1;
  const item = draft(sequence % 2 ? 'RUN_RESUMED' : 'RUN_BLOCKED', sequence);
  assert.equal((await append(ledger, item)).event.sequence, sequence);
  assert.deepEqual(await readdir(dir), ['events.jsonl']);
});
