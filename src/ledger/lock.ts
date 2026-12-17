import { randomBytes } from 'node:crypto';
import { constants as fs } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { LedgerError } from './errors.ts';
import { hasCode, openRegular, readBounded } from './fsops.ts';
import type { LedgerOptions } from './ledger.ts';

function ownerPid(bytes: Buffer): number | null {
  let owner: unknown;
  try {
    owner = JSON.parse(bytes.toString('utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  if (!owner || typeof owner !== 'object' || !('pid' in owner) || !('token' in owner)
    || typeof owner.token !== 'string' || !owner.token.length) return null;
  const pid = owner.pid;
  return typeof pid === 'number' && Number.isInteger(pid) && pid > 0 && pid <= 0x7fffffff ? pid : null;
}

function isDead(pid: number) {
  try {
    process.kill(pid, 0);
    return false;
  } catch (error) {
    if (hasCode(error, 'ESRCH')) return true;
    if (hasCode(error, 'EPERM')) return false;
    throw error;
  }
}

async function inspect(path: string) {
  const file = await openRegular(path, fs.O_RDONLY);
  try {
    return await readBounded(file);
  } finally {
    await file.close();
  }
}

async function reclaim(path: string, staleMs: number) {
  try {
    const before = await inspect(path);
    const pid = ownerPid(before.bytes);
    // File mtimes use the host clock, not the injected event clock.
    const stale = pid === null ? Date.now() - before.mtimeMs > staleMs : isDead(pid);
    if (!stale) return false;
    const after = await inspect(path);
    if (before.ino !== after.ino || before.mtimeMs !== after.mtimeMs || !before.bytes.equals(after.bytes)) {
      return false;
    }
    await unlink(path);
    return true;
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return true;
    throw error;
  }
}

async function acquire(path: string, options: LedgerOptions) {
  const deadline = performance.now() + (options.lockTimeoutMs ?? 2000);
  for (;;) {
    try {
      return await openRegular(path, fs.O_CREAT | fs.O_EXCL | fs.O_WRONLY);
    } catch (error) {
      if (!hasCode(error, 'EEXIST')) throw error;
    }
    if (await reclaim(path, options.unparsableLockStaleMs ?? 5000)) continue;
    const remaining = deadline - performance.now();
    if (remaining <= 0) throw new LedgerError('LOCKED');
    await delay(Math.min(options.lockPollMs ?? 10, remaining));
  }
}

async function release(path: string, ino: number, expected: Buffer | null) {
  const current = await inspect(path);
  if (current.ino !== ino || (expected && !expected.equals(current.bytes))) {
    throw new LedgerError('LOCKED');
  }
  await unlink(path);
}

export async function withLock<T>(path: string, options: LedgerOptions, work: () => Promise<T>) {
  const token = randomBytes(16).toString('hex');
  const content = Buffer.from(JSON.stringify({ pid: process.pid, token }));
  const file = await acquire(path, options);
  let published = false;
  try {
    await file.writeFile(content);
    published = true;
    return await work();
  } finally {
    try {
      await release(path, (await file.stat()).ino, published ? content : null);
    } finally {
      await file.close();
    }
  }
}
