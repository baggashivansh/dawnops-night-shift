import assert from 'node:assert/strict';
import { appendFile, stat, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { FileEffectStore } from '../../../src/workflow/effects.ts';
import { candidate, effects, effectsPath, temp } from './helpers.ts';

const key = 'implement:1';
const result = { outcome: 'ok', candidateSha: candidate(1) };
await test('stub effect: concurrent callers and a reopened store share one private receipt', async t => {
  const root = await temp(t);
  const path = effectsPath(root);
  const store = await FileEffectStore.open(path);
  const produce = t.mock.fn(() => Promise.resolve(result));
  const replies = await Promise.all(Array.from({ length: 12 }, () => store.perform(key, produce)));
  for (const reply of replies) assert.deepEqual(reply, result);
  assert.deepEqual(await (await FileEffectStore.open(path)).perform(key, produce), result);
  assert.equal(produce.mock.callCount(), 1);
  assert.deepEqual(await effects(root), [{ key, result }]);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
});
for (const [name, line] of [['syntax', '{'], ['shape', '{"key":"x"}'], ['oversize', JSON.stringify({ key, result: 'a'.repeat(2 ** 20 + 1) })]] as const) {
  await test(`stub committed effect corruption: ${name}`, async t => {
    const path = effectsPath(await temp(t));
    await writeFile(path, line + '\n', { mode: 0o600 });
    const produce = t.mock.fn(() => Promise.resolve(result));
    await assert.rejects(async () => (await FileEffectStore.open(path)).perform(key, produce), { code: 'EFFECT_STORE_CORRUPT' });
    assert.equal(produce.mock.callCount(), 0);
  });
}
await test('stub uncommitted valid JSON is never trusted or joined to the next receipt', async t => {
  const root = await temp(t);
  const path = effectsPath(root);
  const store = await FileEffectStore.open(path);
  const plan = { outcome: 'ok', planDigest: 'a'.repeat(64) };
  await store.perform('plan', () => Promise.resolve(plan));
  await appendFile(path, JSON.stringify({ key, result: { ...result, candidateSha: candidate(2) } }));
  const produce = t.mock.fn(() => Promise.resolve(result));
  assert.deepEqual(await (await FileEffectStore.open(path)).perform(key, produce), result);
  assert.equal(produce.mock.callCount(), 1);
  assert.deepEqual(await effects(root), [{ key: 'plan', result: plan }, { key, result }]);
});
