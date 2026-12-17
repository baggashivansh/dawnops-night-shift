import { randomUUID } from 'node:crypto';
import { constants as fs } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { AgentWorkflowCheckpoint } from '@future-agi/omega-core';
import { LedgerError } from '../ledger/errors.ts';
import { openRegular, prepareRoot, readBounded, syncDirectory } from '../ledger/fsops.ts';
import { isRunId } from '../run/events.ts';

const limit = 2 ** 20;
function object(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function strings(v: unknown): v is string[] {
  return Array.isArray(v) && v.every(item => typeof item === 'string');
}
function valid(v: unknown, id: string): v is AgentWorkflowCheckpoint {
  return object(v) && typeof v.id === 'string' && typeof v.createdAt === 'string'
    && (v.phase === 'after_superstep' || v.phase === 'finished') && Number.isSafeInteger(v.superstep)
    && strings(v.completedNodeIds) && strings(v.scheduledNodeIds) && strings(v.matchedEdgeIds)
    && strings(v.nextNodeIds) && typeof v.graphFingerprint === 'string' && v.graphFingerprint.length > 0
    && typeof v.superstep === 'number' && v.superstep >= 0 && v.superstep <= 6
    && Number.isFinite(Date.parse(v.createdAt)) && v.id.length > 0
    && object(v.state) && object(v.state.input) && v.state.input.runId === id && object(v.state.nodes);
}

export class CheckpointStore {
  private readonly dir: string;
  private constructor(dir: string) { this.dir = dir; }
  static async open(dir: string) { return new CheckpointStore(await prepareRoot(dir)); }
  private path(id: string) {
    if (!isRunId(id)) throw new LedgerError('INVALID_RUN_ID');
    return join(this.dir, `${id}.json`);
  }

  async save(id: string, checkpoint: unknown) {
    const path = this.path(id);
    const bytes = Buffer.from(JSON.stringify(checkpoint));
    if (bytes.length > limit) throw new Error('CHECKPOINT_TOO_LARGE');
    const temp = join(this.dir, `${randomUUID()}.tmp`);
    const file = await open(temp, 'wx', 0o600);
    try {
      try {
        await file.writeFile(bytes);
        await file.sync();
      } finally { await file.close(); }
      await rename(temp, path);
      await syncDirectory(this.dir);
    } finally { await rm(temp, { force: true }); }
  }

  async load(id: string): Promise<AgentWorkflowCheckpoint | null> {
    const path = this.path(id);
    try {
      const file = await openRegular(path, fs.O_RDONLY);
      try {
        if ((await file.stat()).size > limit) return null;
        const { bytes } = await readBounded(file);
        const text = new TextDecoder('utf8', { fatal: true, ignoreBOM: true }).decode(bytes);
        const value: unknown = JSON.parse(text, (key, item: unknown) => {
          if (['__proto__', 'constructor', 'prototype'].includes(key)) throw new Error('INVALID_HINT');
          return item;
        });
        return bytes.length <= limit && JSON.stringify(value) === text && valid(value, id) ? value : null;
      } finally { await file.close(); }
    } catch { return null; }
  }

  async remove(id: string) { await rm(this.path(id), { force: true }); }
}
