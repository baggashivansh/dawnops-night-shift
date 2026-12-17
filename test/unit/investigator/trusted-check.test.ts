import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { line, temp } from '../ledger/helpers.ts';
import { check, fixtures, output } from './helpers.ts';

const run = (dir: string) => spawnSync(process.execPath, [check, dir], { env: {}, encoding: 'utf8', timeout: 10000 });
for (const name of ['broken', 'clean']) {
  await test(`trusted ${name} exact protocol`, () => {
    const result = run(join(fixtures, name));
    assert.equal(result.status, name === 'broken' ? 1 : 0);
    assert.equal(result.stdout, line(output(name === 'broken')));
    assert.equal(result.stderr, '');
  });
}
await test('fixture sources differ only in tax base', async () => {
  const source = (name: string) => readFile(join(fixtures, name, 'src/checkout.ts'), 'utf8');
  const broken = await source('broken');
  assert.match(broken, /subtotalCents \* 8/);
  assert.equal(broken.replace('subtotalCents * 8', 'taxable * 8'), await source('clean'));
});
await test('unusable fixture fails privately', async t => {
  const dir = await temp(t);
  await mkdir(join(dir, 'src'));
  for (const body of ['', 'throw Error("sentinel")', 'export const x = 1', 'export const checkout = () => ({taxCents:0.1})']) {
    if (body) await writeFile(join(dir, 'src/checkout.ts'), `console.log('sentinel');console.error('sentinel');${body}`);
    const result = run(dir);
    assert.equal(result.status, 70);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^[A-Z_]+\n$/);
  }
});
