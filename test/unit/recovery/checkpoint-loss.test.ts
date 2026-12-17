import assert from 'node:assert/strict';
import { copyFile, rm, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { hint, hints } from '../workflow/helpers.ts';
import { child, crash, golden, snapshot } from './helpers.ts';

for (const damage of ['deleted', 'garbage', 'stale'] as const) {
  await test(`stub implement receipt survives ${damage} Omega checkpoint`, async t => {
    const root = await crash(t, 'happy', 'after-effect', 'implement:1');
    const path = await hint(root);
    if (damage === 'deleted') await rm(hints(root), { recursive: true });
    else if (damage === 'garbage') await writeFile(path, 'not a checkpoint');
    else {
      const earlier = await crash(t, 'happy', 'after-step-started', 'investigate');
      await copyFile(await hint(earlier), path);
    }
    assert.equal(await child(root, 'resume', 'happy'), damage === 'stale');
    const result = await snapshot(root);
    assert.equal(result.state.status, 'AWAITING_REVIEW');
    assert.deepEqual(result, await golden(t, 'happy'));
  });
}
