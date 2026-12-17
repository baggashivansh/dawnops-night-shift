import { constants as fs } from 'node:fs';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { openRegular, readBounded } from '../ledger/fsops.ts';
import { MAX_LEDGER_BYTES } from '../ledger/jsonl.ts';

export interface EffectStore { perform<T>(key: string, produce: () => Promise<T>): Promise<T> }
const queues = new Map<string, Promise<void>>();
const limit = 2 ** 20;

function corrupt(): never {
  throw Object.assign(new Error('EFFECT_STORE_CORRUPT'), { code: 'EFFECT_STORE_CORRUPT' });
}

function cacheable(key: string, value: unknown) {
  if (!value || typeof value !== 'object' || !('outcome' in value) || Object.keys(value).length !== 2) return false;
  if (/^implement:[1-5]$/u.test(key)) {
    return value.outcome === 'ok' && 'candidateSha' in value && typeof value.candidateSha === 'string'
      && /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/u.test(value.candidateSha);
  }
  const hex = (v: unknown) => typeof v === 'string' && /^[a-f0-9]{64}$/u.test(v);
  if (key === 'plan') return value.outcome === 'ok' && 'planDigest' in value && hex(value.planDigest);
  if (!('evidenceDigest' in value) || !hex(value.evidenceDigest)) return false;
  return key === 'investigate' ? value.outcome === 'issue' || value.outcome === 'clean'
    : /^verify:[1-5]$/u.test(key) && value.outcome === 'ok';
}

function receipts(bytes: Buffer) {
  const seen = new Map<string, unknown>();
  let offset = 0;
  for (let end = bytes.indexOf(10); end !== -1; end = bytes.indexOf(10, offset)) {
    if (end - offset + 1 > limit) corrupt();
    const text = new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes.subarray(offset, end));
    const row: unknown = JSON.parse(text);
    if (!row || typeof row !== 'object' || !('key' in row) || typeof row.key !== 'string' || !('result' in row)
      || Object.keys(row).length !== 2 || seen.has(row.key) || !cacheable(row.key, row.result)
      || JSON.stringify(row) !== text) corrupt();
    seen.set(row.key, row.result);
    offset = end + 1;
  }
  return { seen, offset };
}

export class FileEffectStore implements EffectStore {
  private readonly path: string;
  private constructor(path: string) { this.path = resolve(path); }
  static open(path: string) { return Promise.resolve(new FileEffectStore(path)); }

  async perform<T>(key: string, produce: () => Promise<T>): Promise<T> {
    // Different keys also share the torn-tail boundary.
    const prior = queues.get(this.path) ?? Promise.resolve();
    const work = prior.then(() => this.commit(key, produce));
    const tail = work.then(() => undefined, () => undefined);
    queues.set(this.path, tail);
    try { return await work; } finally {
      if (queues.get(this.path) === tail) queues.delete(this.path);
    }
  }

  private async commit<T>(key: string, produce: () => Promise<T>): Promise<T> {
    const file = await openRegular(this.path, fs.O_RDWR | fs.O_CREAT | fs.O_APPEND);
    try {
      const info = await file.stat();
      if (info.nlink !== 1 || (info.mode & 0o777) !== 0o600 || info.size > MAX_LEDGER_BYTES) corrupt();
      const { bytes } = await readBounded(file);
      let parsed;
      try { parsed = receipts(bytes); } catch { corrupt(); }
      const { seen, offset } = parsed;
      // Each workflow key has one fixed, validated result schema.
      if (seen.has(key)) return seen.get(key) as T;
      const result = await produce();
      const json = JSON.stringify({ key, result });
      if (Buffer.byteLength(json) + 1 > limit || !isDeepStrictEqual(JSON.parse(json), { key, result })) corrupt();
      if (!cacheable(key, result)) return result;
      const line = Buffer.from(json + '\n');
      if (line.length > limit || offset + line.length > MAX_LEDGER_BYTES) corrupt();
      receipts(line);
      if (offset !== bytes.length) await file.truncate(offset);
      if ((await file.write(line)).bytesWritten !== line.length) throw new Error('SHORT_EFFECT_WRITE');
      await file.sync();
      return result;
    } finally { await file.close(); }
  }
}
