import assert from 'node:assert/strict';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { event, paths } from '../run/helpers.ts';
import { draft, id, line, rejectsWith, setup } from './helpers.ts';

const last = line(event('HUMAN_APPROVED', 9));
for (const cut of [1, 17, last.length - 2, last.length - 1]) {
  await test('recover exactly ' + String(cut) + ' uncommitted bytes then retry', async t => {
    const { ledger, file } = await setup(t, paths.AWAITING_REVIEW);
    const clean = await readFile(file);
    const prefix = await ledger.read(id);
    await appendFile(file, last.slice(0, cut));
    const torn = await readFile(file);
    const item = draft('HUMAN_APPROVED', 9);
    await rejectsWith(() => ledger.read(id), 'TORN_TAIL');
    await rejectsWith(() => ledger.appendMachine(id, draft('RUN_FAILED')), 'TORN_TAIL');
    await rejectsWith(() => ledger.appendHuman(id, item), 'TORN_TAIL');
    assert.deepEqual(await readFile(file), torn);
    assert.deepEqual(await ledger.recover(id), { truncatedBytes: cut });
    assert.deepEqual(await readFile(file), clean);
    assert.deepEqual(await ledger.read(id), prefix);
    assert.deepEqual(await ledger.recover(id), { truncatedBytes: 0 });
    const retry = await ledger.appendHuman(id, item);
    assert.equal(retry.duplicate, false);
    assert.equal(retry.event.sequence, 9);
  });
}
await test('clean recovery is inert; committed corruption blocks truncation', async t => {
  const { ledger, file } = await setup(t);
  const clean = await readFile(file);
  assert.deepEqual(await ledger.recover(id), { truncatedBytes: 0 });
  assert.deepEqual(await readFile(file), clean);
  await appendFile(file, 'invalid\n' + last + 'fragment');
  const corrupt = await readFile(file);
  await rejectsWith(() => ledger.recover(id), 'LEDGER_CORRUPT');
  assert.deepEqual(await readFile(file), corrupt);
});
for (const fragment of ['', '{"schema']) {
  await test('creation after crash with ' + String(fragment.length) + ' bytes', async t => {
    const { ledger, dir, file } = await setup(t, []);
    await mkdir(dir, { mode: 0o700 });
    await writeFile(file, fragment, { mode: 0o600 });
    if (fragment) {
      await rejectsWith(() => ledger.read(id), 'TORN_TAIL');
      assert.deepEqual(await ledger.recover(id), { truncatedBytes: fragment.length });
      assert.equal((await readFile(file)).length, 0);
    }
    assert.equal((await ledger.appendMachine(id, draft('RUN_CREATED'))).event.sequence, 1);
  });
}
