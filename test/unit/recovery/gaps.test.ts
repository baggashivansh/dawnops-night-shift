import assert from 'node:assert/strict';
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { CheckpointStore } from '../../../src/workflow/checkpoint.ts';
import { hint, hints, id } from '../workflow/helpers.ts';
import { child, crash, golden, snapshot } from './helpers.ts';

await test('G7: a copied checkpoint cannot bind to another run', async t => {
  const root = await crash(t, 'happy', 'after-step-started', 'investigate');
  const store = await CheckpointStore.open(hints(root));
  assert.ok(await store.load(id));
  const other = 'run-0002';
  await copyFile(await hint(root), join(hints(root), `${other}.json`));
  assert.equal(await store.load(other), null);
});

await test('G8: reject a checkpoint ahead of the durable investigation', async t => {
  const root = await crash(t, 'happy', 'after-step-started', 'investigate');
  const later = await crash(t, 'happy', 'after-effect', 'implement:1');
  await copyFile(await hint(later), await hint(root));
  const store = await CheckpointStore.open(hints(root));
  assert.deepEqual((await store.load(id))?.nextNodeIds, ['execute']);
  assert.equal(await child(root, 'resume', 'happy'), false);
  const result = await snapshot(root);
  assert.equal(result.state.status, 'AWAITING_REVIEW');
  assert.deepEqual(result, await golden(t, 'happy'));
});
