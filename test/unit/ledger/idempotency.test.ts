import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import { paths, timestamp } from '../run/helpers.ts';
import { append, draft, id, rejectsWith, setup } from './helpers.ts';

await test('retry keeps original timestamp and sequence even with reordered payload keys', async t => {
  const { root, ledger, file } = await setup(t, []);
  const item = draft('RUN_CREATED', 1);
  const first = await append(ledger, item);
  const later = await FileLedger.open({ root, now: () => new Date(0) });
  const before = await readFile(file, 'utf8');
  assert.equal(before.split('\n').length, 2);
  assert.equal(first.event.timestamp, timestamp);
  assert.equal(first.event.sequence, 1);
  for (const retry of [item, { ...item, payload: { maxAttempts: 2, signal: { ref: 'org/repo#1', kind: 'ci' } } }]) {
    assert.deepEqual(await append(later, retry), { ...first, duplicate: true });
    assert.equal(await readFile(file, 'utf8'), before);
  }
});
await test('same key with changed payload or type conflicts before transition check', async t => {
  const { ledger, file } = await setup(t);
  const before = await readFile(file);
  for (const item of [draft('RUN_CREATED', 1, { maxAttempts: 3 }), draft('INVESTIGATION_STARTED', 1)]) {
    await rejectsWith(() => append(ledger, item), 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(await readFile(file), before);
  }
});
for (const status of ['AWAITING_REVIEW', 'SUCCEEDED'] as const) {
  await test('old events return original event and current state at ' + status, async t => {
    const { ledger, file } = await setup(t, paths[status]);
    const before = await readFile(file);
    const { events, state } = await ledger.read(id);
    for (const event of events) {
      assert.deepEqual(await append(ledger, draft(event.type, event.sequence)), { event, state, duplicate: true });
      assert.deepEqual(await readFile(file), before);
    }
  });
}
