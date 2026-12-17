import assert from 'node:assert/strict';
import { mkdir, realpath, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { createInvestigator } from '../../../src/investigator/index.ts';
import { line, temp } from '../ledger/helpers.ts';
import { config, ctx, evidence, hash, output } from './helpers.ts';

await test('default permissions run a check through a symlinked directory and bind its bytes', async t => {
  const options = await config(t, 'clean');
  const root = await realpath(await temp(t));
  const dir = join(root, 'checks');
  const alias = join(root, 'alias');
  await mkdir(dir);
  const script = Buffer.from(`process.stdout.write(${JSON.stringify(line(output(false)))})`);
  await writeFile(join(dir, 'check.mjs'), script);
  await symlink(dir, alias, 'dir');
  const checkPath = join(alias, 'check.mjs');
  const result = await createInvestigator({ ...options, checkPath })(ctx);
  assert.equal(result.outcome, 'clean', JSON.stringify(result));
  assert.equal((await evidence(options.evidenceRoot)).facts.checkSha256, hash(script));
});

await test('a missing check blocks as runtime unavailable', async t => {
  const options = await config(t);
  const checkPath = join(await temp(t), 'missing.mjs');
  assert.deepEqual(await createInvestigator({ ...options, checkPath })(ctx), {
    outcome: 'blocked', reasonCode: 'RUNTIME_UNAVAILABLE',
  });
});
