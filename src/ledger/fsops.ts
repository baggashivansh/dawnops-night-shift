import { constants as fs } from 'node:fs';
import { lstat, mkdir, open, realpath, type FileHandle } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { LedgerError } from './errors.ts';
import { MAX_LEDGER_BYTES } from './jsonl.ts';

export function hasCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code;
}

export async function guard<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (cause) {
    if (cause instanceof LedgerError) throw cause;
    if (['ELOOP', 'ENOTDIR', 'EISDIR', 'ENXIO'].some(code => hasCode(cause, code))) {
      throw new LedgerError('UNSAFE_PATH');
    }
    throw new LedgerError('IO_ERROR', { cause });
  }
}

export async function prepareRoot(root: string) {
  if (!isAbsolute(root) || root.includes('\0')) throw new LedgerError('UNSAFE_PATH');
  try {
    await mkdir(root, { recursive: true, mode: 0o700 });
  } catch (error) {
    if (hasCode(error, 'EEXIST')) throw new LedgerError('UNSAFE_PATH');
    throw error;
  }
  const path = await realpath(root);
  const info = await lstat(path);
  if (!info.isDirectory() || (info.mode & 0o022)) throw new LedgerError('UNSAFE_PATH');
  return path;
}

async function statIfPresent(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return null;
    throw error;
  }
}

export async function syncDirectory(path: string) {
  const dir = await open(path, fs.O_RDONLY | fs.O_DIRECTORY | fs.O_NOFOLLOW);
  try {
    await dir.sync();
  } finally {
    await dir.close();
  }
}

export async function prepareRun(root: string, dir: string, create: boolean) {
  let created = false;
  if (create) {
    try {
      await mkdir(dir, { mode: 0o700 });
      created = true;
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error;
    }
  }
  const info = await statIfPresent(dir);
  if (!info) throw new LedgerError('LEDGER_NOT_FOUND');
  if (!info.isDirectory()) throw new LedgerError('UNSAFE_PATH');
  if (created) {
    await syncDirectory(dir);
    await syncDirectory(root);
  }
}

export async function openRegular(path: string, flags: number) {
  const info = await statIfPresent(path);
  if (info && !info.isFile()) throw new LedgerError('UNSAFE_PATH');
  const file = await open(path, flags | fs.O_NOFOLLOW | fs.O_NONBLOCK, 0o600);
  try {
    if (!(await file.stat()).isFile()) throw new LedgerError('UNSAFE_PATH');
    return file;
  } catch (error) {
    await file.close();
    throw error;
  }
}

export async function readBounded(file: FileHandle) {
  const { size, mtimeMs, ino } = await file.stat();
  if (size > MAX_LEDGER_BYTES) throw new LedgerError('LEDGER_CORRUPT');
  // A concurrent append cannot extend this snapshot beyond the checked size.
  const bytes = Buffer.alloc(size);
  let offset = 0;
  while (offset < size) {
    const { bytesRead } = await file.read(bytes, offset, size - offset, offset);
    if (!bytesRead) throw new LedgerError('IO_ERROR');
    offset += bytesRead;
  }
  return { bytes, mtimeMs, ino };
}

export async function appendLine(path: string, dir: string, line: string) {
  const file = await openRegular(path, fs.O_WRONLY | fs.O_APPEND | fs.O_CREAT);
  try {
    const bytes = Buffer.from(line);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesWritten } = await file.write(bytes.subarray(offset));
      if (!bytesWritten) throw new LedgerError('IO_ERROR');
      offset += bytesWritten;
    }
    await file.sync();
    await syncDirectory(dir);
  } finally {
    await file.close();
  }
}
