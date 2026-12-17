import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, opendir } from 'node:fs/promises';
import { join } from 'node:path';

export interface TreeEntry {
  path: string; kind: 'file' | 'dir' | 'symlink' | 'other'; size: number; mode: number;
  sha256?: string; content?: Buffer;
}
export interface TreeSnapshot { entries: TreeEntry[]; truncated: boolean }
export const byteOrder = (a: string, b: string) => Buffer.compare(Buffer.from(a), Buffer.from(b));

async function digest(path: string, entry: TreeEntry) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const hash = createHash('sha256');
    const buffer = Buffer.alloc(Math.min(65536, entry.size));
    let remaining = entry.size;
    while (remaining) {
      const length = Math.min(buffer.length, remaining);
      const { bytesRead } = await file.read(buffer, 0, length);
      if (bytesRead !== length) throw new Error('SHORT_READ');
      remaining -= length;
      hash.update(buffer.subarray(0, length));
    }
    if ((await file.stat()).size !== entry.size) throw new Error('SIZE_CHANGED');
    if (entry.size <= 65536) entry.content = buffer;
    entry.sha256 = hash.digest('hex');
  } finally { await file.close(); }
}

export async function snapshotTree(dir: string): Promise<TreeSnapshot> {
  const tree: TreeSnapshot = { entries: [], truncated: false };
  async function walk(prefix: string, depth: number) {
    for await (const item of await opendir(join(dir, prefix))) {
      if (tree.entries.length >= 256 || depth > 8) { tree.truncated = true; return; }
      const path = prefix + item.name;
      const full = join(dir, path);
      try {
        if (path.includes('\uFFFD')) throw new Error('AMBIGUOUS_NAME');
        const s = await lstat(full);
        const kind = s.isDirectory() ? 'dir' : s.isSymbolicLink() ? 'symlink' : s.isFile() ? 'file' : 'other';
        const entry = { path, kind, size: s.size, mode: s.mode & 0o7777 } satisfies TreeEntry;
        tree.entries.push(entry);
        if (kind === 'dir') await walk(path + '/', depth + 1);
        if (kind === 'file') {
          if (s.size > 1048576) tree.truncated = true;
          else await digest(full, entry);
        }
      } catch { tree.truncated = true; }
    }
  }
  try {
    if ((await lstat(dir)).isDirectory()) await walk('', 1);
    else tree.truncated = true;
  } catch { tree.truncated = true; }
  tree.entries.sort((a,b) => byteOrder(a.path,b.path));
  return tree;
}
