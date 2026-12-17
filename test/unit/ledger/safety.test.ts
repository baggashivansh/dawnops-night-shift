import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, readdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { RunErrorCode } from '../../../src/run/events.ts';
import { replay } from '../../../src/run/state.ts';
import { B, event, history, paths } from '../run/helpers.ts';
import { draft, id, line, rejectsWith, setup, temp } from './helpers.ts';

await test('all entry points reject invalid IDs before creating anything', async t => {
  const { ledger, root } = await setup(t, []);
  for (const bad of ['../x', 'a/b', 'a\\b', '.', '..', '', 'short', 'a'.repeat(65), 'RUN-0001', 'run-0001\0', 'run‐0001', 'run-0001/../../x']) {
    await rejectsWith(() => ledger.read(bad), 'INVALID_RUN_ID');
    await rejectsWith(() => ledger.recover(bad), 'INVALID_RUN_ID');
    await rejectsWith(() => ledger.appendMachine(bad, draft('RUN_CREATED')), 'INVALID_RUN_ID');
    await rejectsWith(() => ledger.appendHuman(bad, draft('HUMAN_APPROVED')), 'INVALID_RUN_ID');
    assert.deepEqual(await readdir(root), []);
  }
});
await test('never follow a run directory symlink', async t => {
  const { ledger, dir } = await setup(t, []);
  const outside = await temp(t);
  await symlink(outside, dir);
  await rejectsWith(() => ledger.appendMachine(id, draft('RUN_CREATED')), 'UNSAFE_PATH');
  await rejectsWith(() => ledger.read(id), 'UNSAFE_PATH');
  await rejectsWith(() => ledger.recover(id), 'UNSAFE_PATH');
  assert.deepEqual(await readdir(outside), []);
});
for (const name of ['events.jsonl', 'events.lock']) {
  for (const kind of ['symlink', 'directory', 'FIFO']) {
    await test(name + ' must not be a ' + kind, async t => {
      const { ledger, dir } = await setup(t, []);
      await mkdir(dir, { mode: 0o700 });
      const target = join(dir, name);
      const outside = join(await temp(t), 'sentinel');
      await writeFile(outside, 'untouched');
      if (kind === 'symlink') await symlink(outside, target);
      else if (kind === 'directory') await mkdir(target);
      else execFileSync('mkfifo', [target]);
      await rejectsWith(() => ledger.appendMachine(id, draft('RUN_CREATED')), 'UNSAFE_PATH');
      await rejectsWith(() => ledger.recover(id), 'UNSAFE_PATH');
      if (name === 'events.jsonl') await rejectsWith(() => ledger.read(id), 'UNSAFE_PATH');
      assert.equal(await readFile(outside, 'utf8'), 'untouched');
    });
  }
}
const start = event('RUN_CREATED');
const next = event('INVESTIGATION_STARTED', 2);
const review = history(paths.AWAITING_REVIEW);
const edits: [string, unknown[], RunErrorCode?][] = [
  ['foreign run', [{ ...start, runId: 'run-0002' }]],
  ['gap', [start, { ...next, sequence: 3 }], 'SEQUENCE_VIOLATION'],
  ['duplicate ID', [start, { ...next, eventId: start.eventId }], 'DUPLICATE_EVENT_ID'],
  ['duplicate sequence', [start, { ...next, sequence: 1 }], 'SEQUENCE_VIOLATION'],
  ['regression', [start, next, { ...event('INVESTIGATION_COMPLETED', 3), sequence: 1 }], 'SEQUENCE_VIOLATION'],
  ['unknown', [start, { ...next, type: 'UNKNOWN' }], 'UNKNOWN_EVENT_TYPE'],
  ['after terminal', [...history(paths.SUCCEEDED), event('RUN_FAILED', 10)], 'ILLEGAL_TRANSITION'],
  ['success without approval', [...review, { ...event('HUMAN_APPROVED', 9), type: 'SUCCEEDED' }], 'UNKNOWN_EVENT_TYPE'],
  ['wrong candidate', [...review, event('HUMAN_APPROVED', 9, { candidateSha: B })], 'CANDIDATE_MISMATCH'],
];
for (const [name, events, code] of edits) {
  await test('reject edited history: ' + name, async t => {
    const { ledger, file } = await setup(t);
    const bytes = events.map(line).join('');
    await writeFile(file, bytes);
    const failure = code === undefined || code === 'UNKNOWN_EVENT_TYPE' ? 'LEDGER_CORRUPT' : 'REPLAY_FAILED';
    await rejectsWith(() => ledger.read(id), failure, code);
    await rejectsWith(() => ledger.appendMachine(id, draft('RUN_FAILED')), failure, code);
    await rejectsWith(() => ledger.appendHuman(id, draft('HUMAN_APPROVED')), failure, code);
    assert.equal(await readFile(file, 'utf8'), bytes);
  });
}
await test('1000 legal events leave no room for another resume', async t => {
  const { ledger, file } = await setup(t);
  const events = [start];
  for (let i = 2; i <= 1000; i++) events.push(event(i % 2 ? 'RUN_RESUMED' : 'RUN_BLOCKED', i));
  const bytes = events.map(line).join('');
  await writeFile(file, bytes);
  assert.equal((await ledger.read(id)).state.status, 'BLOCKED');
  await rejectsWith(() => ledger.appendHuman(id, draft('RUN_RESUMED', 1001)), 'LEDGER_FULL');
  assert.equal(await readFile(file, 'utf8'), bytes);
});
await test('invalid drafts never leak canaries into errors or disk', async t => {
  const { ledger, file } = await setup(t);
  const before = await readFile(file);
  const secret = 'ghp_' + 'A'.repeat(35);
  for (const canary of [secret, 'bad-canary', 'large-canary' + 'x'.repeat(9000)]) {
    const item = draft('RUN_FAILED', 2, { reasonCode: canary });
    const marker = canary.slice(0, 12);
    await rejectsWith(() => ledger.appendMachine(id, item), 'EVENT_REJECTED',
      canary === secret ? 'SECRET_SHAPED_VALUE' : 'MALFORMED_EVENT', marker);
    const bytes = await readFile(file);
    assert.ok(!bytes.includes(marker));
    assert.deepEqual(bytes, before);
  }
});
await test('LIMITATION: matching forged approval replays as authentic', async t => {
  const { ledger, file } = await setup(t, paths.AWAITING_REVIEW);
  const forged = [...review, event('HUMAN_APPROVED', 9)];
  await writeFile(file, forged.map(line).join(''));
  const { state } = await ledger.read(id);
  assert.deepEqual(state, replay(forged));
  assert.equal(state.status, 'SUCCEEDED');
});
