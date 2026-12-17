import assert from 'node:assert/strict';
import { appendFile } from 'node:fs/promises';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import type { EffectStore } from '../../../src/workflow/effects.ts';
import { effects } from '../workflow/helpers.ts';
import { child, crash } from './helpers.ts';

export class NaiveEffectStore implements EffectStore {
  readonly path: string;
  constructor(path: string) { this.path = path; }
  async perform<T>(key: string, produce: () => Promise<T>) {
    const result = await produce();
    await appendFile(this.path, JSON.stringify({ key, result }) + '\n', { mode: 0o600 });
    return result;
  }
}
// The fixture imports just the deliberately unsafe double, never the tests.
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  for (const control of ['naive', 'blind'] as const) {
    await test(`stub negative control detects duplicate ${control} effects`, async t => {
      const root = await crash(t, 'happy', 'after-effect', 'implement:1', control);
      const prefix = ['investigate', 'plan', 'implement:1'];
      assert.deepEqual((await effects(root)).map(e => e.key), prefix);
      await child(root, 'resume', 'happy', '', '', control);
      const rows = await effects(root);
      assert.deepEqual(rows.map(e => e.key), [...prefix, ...(control === 'blind' ? prefix : ['implement:1']), 'verify:1']);
      const duplicates = rows.filter(e => e.key === 'implement:1');
      assert.equal(duplicates.length, 2);
      assert.deepEqual(duplicates[0], duplicates[1]);
    });
  }
}
