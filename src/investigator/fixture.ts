import { createHash } from 'node:crypto';
import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';

export interface FixtureInfo { dir: string; name: string; treeSha256: string; fileCount: number }
export class FixtureError extends Error {
  readonly code: string;
  constructor(code: string) { super(code); this.code = code; }
}

async function select(root: string, name: string) {
  const parts = name.split('/');
  if (parts.length > 3 || parts.some(p => !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(p))) {
    throw new FixtureError('INVALID_NAME');
  }
  let dir = await realpath(root);
  for (const part of parts) {
    dir = join(dir, part);
    if (!(await lstat(dir)).isDirectory()) throw new FixtureError('INVALID_DIRECTORY');
  }
  if (await realpath(dir) !== dir) throw new FixtureError('INVALID_PATH');
  return dir;
}

async function collect(dir: string) {
  const files: { path: Buffer; content: Buffer }[] = [];
  let total = 0;
  async function walk(prefix: string, depth: number) {
    for (const entry of await readdir(join(dir, prefix), { encoding: 'buffer' })) {
      if (depth > 6 || !Buffer.from(entry.toString()).equals(entry)) throw new FixtureError('INVALID_ENTRY');
      const relative = prefix + entry.toString();
      const path = join(dir, relative);
      const stat = await lstat(path);
      if (stat.isDirectory()) {
        await walk(relative + '/', depth + 1);
        continue;
      }
      if (!stat.isFile()) throw new FixtureError('INVALID_TYPE');
      total += stat.size;
      if (files.length >= 64 || stat.size > 65536 || total > 524288) throw new FixtureError('LIMIT_EXCEEDED');
      const content = await readFile(path);
      if (content.length !== stat.size) throw new FixtureError('SIZE_CHANGED');
      files.push({ path: Buffer.from(relative), content });
    }
  }
  await walk('', 1);
  return files.sort((a, b) => a.path.compare(b.path));
}

export async function inspectFixture(root: string, name: string): Promise<FixtureInfo> {
  try {
    const dir = await select(root, name);
    const files = await collect(dir);
    const hash = createHash('sha256');
    const length = Buffer.alloc(4);
    for (const { path, content } of files) {
      for (const bytes of [path, content]) {
        length.writeUInt32BE(bytes.length);
        hash.update(length).update(bytes);
      }
    }
    return { dir, name, treeSha256: hash.digest('hex'), fileCount: files.length };
  } catch (error) {
    if (error instanceof FixtureError) throw error;
    throw new FixtureError('INSPECTION_FAILED');
  }
}
