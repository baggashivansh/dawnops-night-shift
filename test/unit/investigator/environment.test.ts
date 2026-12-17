import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { createInvestigator } from '../../../src/investigator/index.ts';
import { line, temp } from '../ledger/helpers.ts';
import { config, ctx, output } from './helpers.ts';

await test('investigator runs the check without inheriting the parent environment', async t => {
  const options = await config(t, 'clean');
  const checkPath = join(await temp(t), 'environment.mjs');
  await writeFile(checkPath, `
    if (process.env.DAWNOPS_TEST_CANARY !== undefined ||
        Object.keys(process.env).some(key => key !== '__CF_USER_TEXT_ENCODING')) process.exit(70);
    process.stdout.write(${JSON.stringify(line(output(false)))});
  `);

  process.env.DAWNOPS_TEST_CANARY = 'leak';
  try {
    const result = await createInvestigator({ ...options, checkPath, restrictFs: false })(ctx);
    assert.ok(result.outcome === 'clean');
    assert.match(result.evidenceDigest, /^[a-f0-9]{64}$/);
    assert.equal(spawnSync(process.execPath, [checkPath]).status, 70);
  } finally {
    delete process.env.DAWNOPS_TEST_CANARY;
  }
});
