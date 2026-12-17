import assert from 'node:assert/strict';
import { chmod, mkdir, realpath, rename, symlink, utimes, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { inspectFixture, FixtureError } from '../../../src/investigator/fixture.ts';
import { temp } from '../ledger/helpers.ts';

const invalid = (root: string, name: string) => assert.rejects(() => inspectFixture(root, name),
  (e: unknown) => e instanceof FixtureError && Boolean(e.code));
await test('tree digest frames names and content, ignores metadata', async t => {
  const root = await temp(t);
  const dir = join(root, 'app');
  await mkdir(dir);
  const a = join(dir, 'a');
  const ab = join(dir, 'ab');
  await writeFile(a, 'bc');
  const inspect = () => inspectFixture(root, 'app');
  const first = await inspect();
  assert.match(first.treeSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(first, { name: 'app', dir: await realpath(dir), fileCount: 1, treeSha256: first.treeSha256 });
  await chmod(a, 0o600);
  await utimes(a, 1, 1);
  assert.deepEqual(await inspect(), first);
  await rename(a, ab);
  const renamed = await inspect();
  assert.notEqual(renamed.treeSha256, first.treeSha256);
  await writeFile(ab, 'c');
  const edited = await inspect();
  assert.notEqual(edited.treeSha256, renamed.treeSha256);
  assert.notEqual(edited.treeSha256, first.treeSha256);
});
await test('reject unsafe fixture names and links', async t => {
  const root = await temp(t);
  const outside = await temp(t);
  await mkdir(join(outside, 'app'));
  await mkdir(join(root, 'app'));
  await symlink(outside, join(root, 'link'));
  await writeFile(join(outside, 'file'), 'x');
  await symlink(join(outside, 'file'), join(root, 'app/link'));
  for (const name of ['.', '..', '../a', '/abs', 'a\\b', 'a\0b', '', 'a//b', 'a/', 'a'.repeat(65), 'a/b/c/d',
    'has space', '-a', 'link', 'link/app', 'app']) await invalid(root, name);
});
await test('reject special files and resource excess', async t => {
  const root = await temp(t);
  for (const name of ['count', 'size', 'total', 'deep', 'fifo']) await mkdir(join(root, name));
  for (let i = 0; i < 65; i++) await writeFile(join(root, 'count', String(i)), '');
  for (let i = 0; i < 9; i++) await writeFile(join(root, 'total', String(i)), Buffer.alloc(65536));
  await writeFile(join(root, 'size/file'), Buffer.alloc(65537));
  await mkdir(join(root, 'deep/a/b/c/d/e/f/g'), { recursive: true });
  await writeFile(join(root, 'deep/a/b/c/d/e/f/g/file'), '');
  for (const name of ['count', 'size', 'total', 'deep']) await invalid(root, name);
  const fifo = spawnSync('/usr/bin/mkfifo', [join(root, 'fifo/pipe')], { env: {} });
  if (fifo.error) { t.diagnostic('FIFO skipped: /usr/bin/mkfifo unavailable'); return; }
  assert.equal(fifo.status, 0);
  await invalid(root, 'fifo');
});
