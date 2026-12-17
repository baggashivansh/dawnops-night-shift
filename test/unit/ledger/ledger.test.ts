import assert from 'node:assert/strict';
import { chmod, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { serializeEvent } from '../../../src/ledger/jsonl.ts';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import { HUMAN_EVENT_TYPES } from '../../../src/run/events.ts';
import { replay } from '../../../src/run/state.ts';
import { history, paths, types } from '../run/helpers.ts';
import { draft, id, now, rejectsWith, setup, temp } from './helpers.ts';

await test('absolute private directory required', async t => {
  const root = await temp(t);
  await rejectsWith(() => FileLedger.open({ root: 'relative', now }), 'UNSAFE_PATH');
  const file = join(root, 'file');
  await writeFile(file, '');
  await rejectsWith(() => FileLedger.open({ root: file, now }), 'UNSAFE_PATH', undefined, root);
  for (const mode of [0o720, 0o702]) {
    await chmod(root, mode);
    await rejectsWith(() => FileLedger.open({ root, now }), 'UNSAFE_PATH');
  }
});
await test('recursive creation and private lifecycle bytes', async t => {
  const root = join(await temp(t), 'nested', 'ledger');
  const ledger = await FileLedger.open({ root, now });
  const dir = join(root, id);
  const file = join(dir, 'events.jsonl');
  for (const [i, type] of paths.AWAITING_REVIEW.entries()) {
    const result = await ledger.appendMachine(id, draft(type, i + 1));
    assert.equal(result.duplicate, false);
    assert.equal(result.event.sequence, i + 1);
  }
  assert.equal((await ledger.read(id)).state.status, 'AWAITING_REVIEW');
  const result = await ledger.appendHuman(id, draft('HUMAN_APPROVED', 9));
  const expected = history(paths.SUCCEEDED);
  assert.equal(result.state.status, 'SUCCEEDED');
  assert.deepEqual(result.state, replay(expected));
  const read = await ledger.read(id);
  assert.deepEqual(read, { events: expected, state: result.state });
  assert.equal(await readFile(file, 'utf8'), read.events.map(serializeEvent).join(''));
  for (const path of [root, dir, file]) assert.equal((await stat(path)).mode & 0o777, path === file ? 0o600 : 0o700);
});
await test('all types enforce producer path before legality', async t => {
  const { ledger, file } = await setup(t);
  const before = await readFile(file);
  for (const type of types) {
    await rejectsWith(() => HUMAN_EVENT_TYPES.has(type) ? ledger.appendMachine(id, draft(type))
      : ledger.appendHuman(id, draft(type)), 'WRONG_APPEND_PATH');
    assert.deepEqual(await readFile(file), before);
  }
});
await test('missing run, missing file and empty file require creation', async t => {
  const { ledger, dir, file } = await setup(t, []);
  for (const stage of ['missing', 'directory', 'empty']) {
    if (stage === 'directory') await mkdir(dir, { recursive: true, mode: 0o700 });
    if (stage === 'empty') await writeFile(file, '');
    await rejectsWith(() => ledger.read(id), 'LEDGER_NOT_FOUND');
    await rejectsWith(() => ledger.appendMachine(id, draft('INVESTIGATION_STARTED')), 'LEDGER_NOT_FOUND');
    await rejectsWith(() => ledger.appendHuman(id, draft('HUMAN_APPROVED')), 'LEDGER_NOT_FOUND');
  }
});
await test('second creation with fresh key is illegal', async t => {
  const { ledger, file } = await setup(t);
  const before = await readFile(file);
  await rejectsWith(() => ledger.appendMachine(id, draft('RUN_CREATED')), 'EVENT_REJECTED', 'ILLEGAL_TRANSITION');
  assert.deepEqual(await readFile(file), before);
});
