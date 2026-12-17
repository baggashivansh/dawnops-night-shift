import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { mkdir, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import { draft, id, now, rejectsWith, setup } from './helpers.ts';

await test('an idempotency key binds the event type even with identical payloads', async t => {
  const { ledger, file } = await setup(t);
  const item = { eventId: 'step-x', payload: { reasonCode: 'SAME_REASON' } };
  const blocked = { ...item, type: 'RUN_BLOCKED' } as const;
  const first = await ledger.appendMachine(id, blocked);
  const digest = async () => createHash('sha256').update(await readFile(file)).digest('hex');
  const before = await digest();
  await rejectsWith(() => ledger.appendMachine(id, { ...item, type: 'RUN_FAILED' }), 'IDEMPOTENCY_CONFLICT');
  assert.equal(await digest(), before);
  assert.equal((await ledger.read(id)).state.status, 'BLOCKED');
  assert.deepEqual(await ledger.appendMachine(id, blocked), { ...first, duplicate: true });
  assert.equal(await digest(), before);
});

await test('non-creation operations never create a missing run directory', async t => {
  const { ledger, root } = await setup(t, []);
  const before = await readdir(root);
  assert.deepEqual(before, []);
  for (const operation of [
    () => ledger.appendMachine(id, draft('INVESTIGATION_STARTED')),
    () => ledger.appendMachine(id, draft('RUN_FAILED')),
    () => ledger.appendHuman(id, draft('HUMAN_APPROVED')),
    () => ledger.read(id),
    () => ledger.recover(id),
  ]) {
    await rejectsWith(operation, 'LEDGER_NOT_FOUND');
    assert.deepEqual(await readdir(root), before);
  }
});

await test('recover and read leave an empty run directory empty', async t => {
  const { ledger, dir } = await setup(t, []);
  await mkdir(dir, { mode: 0o700 });
  await rejectsWith(() => ledger.recover(id), 'LEDGER_NOT_FOUND');
  assert.deepEqual(await readdir(dir), []);
  await rejectsWith(() => ledger.read(id), 'LEDGER_NOT_FOUND');
  assert.deepEqual(await readdir(dir), []);
});

await test('a live PID 1 lock cannot be reclaimed', async t => {
  const { ledger, lock } = await setup(t);
  // PID 1 is alive whether probing it succeeds as root or returns EPERM for another user.
  const owner = Buffer.from(JSON.stringify({ pid: 1, token: 'a'.repeat(32) }));
  await writeFile(lock, owner, { mode: 0o600 });
  await rejectsWith(() => ledger.appendMachine(id, draft('INVESTIGATION_STARTED', 2)), 'LOCKED');
  assert.deepEqual(await readFile(lock), owner);
});

await test('losing lock ownership preserves the foreign lock and the committed event', async t => {
  const { root, lock } = await setup(t);
  const foreign = Buffer.from(JSON.stringify({ pid: process.pid, token: 'b'.repeat(32) }));
  let calls = 0;
  const writer = await FileLedger.open({
    root,
    now: () => {
      if (++calls === 1) writeFileSync(lock, foreign, { flag: 'r+' });
      return now();
    },
  });
  const item = draft('INVESTIGATION_STARTED', 2);
  await rejectsWith(() => writer.appendMachine(id, item), 'LOCKED');
  assert.deepEqual(await readFile(lock), foreign);
  await unlink(lock);

  // The acknowledgement was lost, but the effect is durable and retrying is idempotent.
  const fresh = await FileLedger.open({ root, now });
  const { events, state } = await fresh.read(id);
  assert.equal(events.length, 2);
  assert.equal(events[1]?.eventId, item.eventId);
  assert.equal(state.status, 'INVESTIGATING');
  assert.deepEqual(await fresh.appendMachine(id, item), { event: events[1], state, duplicate: true });
  assert.deepEqual(await fresh.read(id), { events, state });
});
