import assert from 'node:assert/strict';
import { appendFile, chmod, readdir, unlink, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { inspect } from 'node:util';
import { LedgerError } from '../../../src/ledger/errors.ts';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import { event, payloads } from '../run/helpers.ts';
import { draft, id, line, rejectsWith, setup } from './helpers.ts';

await test('R2 invalid creates leave the root unchanged', async t => {
  const { ledger, root } = await setup(t, []);
  const before = await readdir(root);
  const item = draft('RUN_CREATED', 1);
  const valid = payloads.RUN_CREATED;
  const secret = { ...valid, signal: { kind: 'ci', ref: 'ghp_' + 'A'.repeat(35) } };
  for (const payload of [secret, { ...valid, extra: true }, { signal: valid.signal },
    { ...valid, maxAttempts: '2' }, { ...valid, signal: false }]) {
    await rejectsWith(() => ledger.appendMachine(id, { ...item, payload }), 'EVENT_REJECTED',
      payload === secret ? 'SECRET_SHAPED_VALUE' : 'MALFORMED_EVENT');
    assert.deepEqual(await readdir(root), before);
  }
  const first = await ledger.appendMachine(id, item);
  assert.equal(first.duplicate, false);
  assert.deepEqual(await ledger.appendMachine(id, item), { ...first, duplicate: true });
});

await test('R3 IO errors expose errno without paths or cause', async t => {
  if (process.getuid?.() === 0) { t.skip('root can read mode 000 files'); return; }
  const { ledger, file, root, dir } = await setup(t);
  await chmod(file, 0);
  try {
    await assert.rejects(ledger.read(id), (error: unknown) => {
      assert.ok(error instanceof LedgerError);
      assert.equal(error.code, 'IO_ERROR');
      assert.equal(error.errno, 'EACCES');
      assert.equal(error.cause, undefined);
      for (const text of [inspect(error, { depth: 10 }), error.stack ?? '', error.message, JSON.stringify(error)]) {
        for (const path of [root, dir, id]) assert.ok(!text.includes(path));
      }
      return true;
    });
  } finally {
    await chmod(file, 0o600);
  }
});

const owner = JSON.stringify({ pid: process.pid, token: 'other-owner' });
const next = line(event('INVESTIGATION_STARTED', 2));
await test('R4a persistent tail reports TORN_TAIL and releases lock', async t => {
  const { ledger, dir, file } = await setup(t);
  await appendFile(file, next.slice(0, 20));
  await rejectsWith(() => ledger.read(id), 'TORN_TAIL');
  assert.deepEqual(await readdir(dir), ['events.jsonl']);
});
await test('R4b read waits for a live writer to finish the line', async t => {
  const { root, lock, file } = await setup(t);
  const ledger = await FileLedger.open({ root, lockTimeoutMs: 600, lockPollMs: 4 });
  await writeFile(lock, owner);
  await appendFile(file, next.slice(0, 20));
  const read = ledger.read(id);
  const finish = delay(40).then(async () => {
    await appendFile(file, next.slice(20));
    await unlink(lock);
  });
  const [result, writer] = await Promise.allSettled([read, finish]);
  if (writer.status === 'rejected') throw writer.reason;
  if (result.status === 'rejected') throw result.reason;
  assert.equal(result.value.state.status, 'INVESTIGATING');
  assert.equal(result.value.events.length, 2);
});
await test('R4c torn read times out with LOCKED', async t => {
  const { ledger, lock, file } = await setup(t);
  await writeFile(lock, owner);
  await appendFile(file, next.slice(0, 20));
  const start = performance.now();
  await rejectsWith(() => ledger.read(id), 'LOCKED');
  assert.ok(performance.now() - start >= 75);
});
await test('R4d clean read bypasses a live lock', async t => {
  const { root, lock } = await setup(t);
  const ledger = await FileLedger.open({ root, lockTimeoutMs: 1000 });
  await writeFile(lock, owner);
  const start = performance.now();
  assert.equal((await ledger.read(id)).state.status, 'QUEUED');
  assert.ok(performance.now() - start < 500);
});
