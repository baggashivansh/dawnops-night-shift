import { constants as fs } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { HUMAN_EVENT_TYPES, isRunId, RunError, validateEvent, type EventType, type RunEvent } from '../run/events.ts';
import { applyEvent, replay, type RunState } from '../run/state.ts';
import { LedgerError } from './errors.ts';
import { appendLine, guard, hasCode, openRegular, prepareRoot, prepareRun, readBounded } from './fsops.ts';
import { MAX_EVENTS_PER_RUN, parseLedger, serializeEvent } from './jsonl.ts';
import { withLock } from './lock.ts';

export interface LedgerOptions {
  root: string;
  now?: () => Date;
  lockTimeoutMs?: number;
  lockPollMs?: number;
  unparsableLockStaleMs?: number;
}
export interface EventDraft { eventId: string; type: EventType; payload: unknown }
export interface AppendResult { event: RunEvent; state: RunState; duplicate: boolean }
export interface ReadResult { events: readonly RunEvent[]; state: RunState }
export interface RecoverResult { truncatedBytes: number }

function paths(root: string, runId: string) {
  if (!isRunId(runId)) throw new LedgerError('INVALID_RUN_ID');
  return {
    dir: join(root, runId),
    file: join(root, runId, 'events.jsonl'),
    lock: join(root, runId, 'events.lock'),
  };
}

function replayHistory(events: readonly RunEvent[]) {
  try {
    return events.length ? replay(events) : null;
  } catch (error) {
    if (!(error instanceof RunError)) throw error;
    throw new LedgerError('REPLAY_FAILED', { runErrorCode: error.code });
  }
}

async function load(path: string, runId: string, recover = false) {
  const file = await openRegular(path, recover ? fs.O_RDWR : fs.O_RDONLY).catch((error: unknown) => {
    if (!hasCode(error, 'ENOENT')) throw error;
    if (recover) throw new LedgerError('LEDGER_NOT_FOUND');
    return null;
  });
  if (!file) return { events: [], state: null, truncatedBytes: 0 };
  try {
    const { bytes } = await readBounded(file);
    const { events, committedBytes, tornTail } = parseLedger(bytes, runId);
    if (tornTail && !recover) throw new LedgerError('TORN_TAIL');
    const state = replayHistory(events);
    if (tornTail) {
      await file.truncate(committedBytes);
      await file.sync();
    }
    return { events, state, truncatedBytes: tornTail?.bytes ?? 0 };
  } finally {
    await file.close();
  }
}

function decide(runId: string, draft: EventDraft, history: { events: readonly RunEvent[]; state: RunState | null }, now: () => Date): AppendResult {
  const { events, state } = history;
  const { eventId, type, payload } = draft;
  if (!state && type !== 'RUN_CREATED') throw new LedgerError('LEDGER_NOT_FOUND');
  const prior = events.find(event => event.eventId === eventId);
  if (prior && state) {
    if (prior.type !== type || !isDeepStrictEqual(prior.payload, payload)) {
      throw new LedgerError('IDEMPOTENCY_CONFLICT');
    }
    return { event: prior, state, duplicate: true };
  }
  if (events.length >= MAX_EVENTS_PER_RUN) throw new LedgerError('LEDGER_FULL');
  try {
    const event = validateEvent({
      schemaVersion: 1, eventId, runId, sequence: events.length + 1, type, timestamp: now().toISOString(), payload,
    });
    return { event, state: applyEvent(state, event), duplicate: false };
  } catch (error) {
    if (!(error instanceof RunError)) throw error;
    throw new LedgerError('EVENT_REJECTED', { runErrorCode: error.code });
  }
}

export class FileLedger {
  readonly #options: LedgerOptions;
  readonly #now: () => Date;

  private constructor(options: LedgerOptions) {
    this.#options = options;
    this.#now = options.now ?? (() => new Date());
  }

  static open(options: LedgerOptions): Promise<FileLedger> {
    return guard(async () => new FileLedger({ ...options, root: await prepareRoot(options.root) }));
  }

  appendMachine(runId: string, draft: EventDraft): Promise<AppendResult> {
    return this.#append(runId, draft, false);
  }

  appendHuman(runId: string, draft: EventDraft): Promise<AppendResult> {
    return this.#append(runId, draft, true);
  }

  #append(runId: string, input: EventDraft, human: boolean): Promise<AppendResult> {
    return guard(async () => {
      const { root } = this.#options;
      const { dir, file, lock } = paths(root, runId);
      const { type, eventId, payload } = input;
      if (HUMAN_EVENT_TYPES.has(type) !== human) throw new LedgerError('WRONG_APPEND_PATH');
      const draft = { type, eventId, payload };
      if (type === 'RUN_CREATED') {
        decide(runId, draft, { events: [], state: null }, this.#now);
      }
      await prepareRun(root, dir, type === 'RUN_CREATED');
      return withLock(lock, this.#options, async () => {
        const history = await load(file, runId);
        const result = decide(runId, draft, history, this.#now);
        if (!result.duplicate) await appendLine(file, dir, serializeEvent(result.event));
        return result;
      });
    });
  }

  read(runId: string): Promise<ReadResult> {
    return guard(async () => {
      const { root } = this.#options;
      const { dir, file, lock } = paths(root, runId);
      await prepareRun(root, dir, false);
      const { events, state } = await load(file, runId).catch((error: unknown) => {
        if (!(error instanceof LedgerError) || error.code !== 'TORN_TAIL') throw error;
        return withLock(lock, this.#options, () => load(file, runId));
      });
      if (!state) throw new LedgerError('LEDGER_NOT_FOUND');
      return { events, state };
    });
  }

  recover(runId: string): Promise<RecoverResult> {
    return guard(async () => {
      const { root } = this.#options;
      const { dir, file, lock } = paths(root, runId);
      await prepareRun(root, dir, false);
      return withLock(lock, this.#options, async () => {
        const { truncatedBytes } = await load(file, runId, true);
        return { truncatedBytes };
      });
    });
  }
}
