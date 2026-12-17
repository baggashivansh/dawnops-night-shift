import type { EventType, RunEvent } from '../run/events.ts';
import type { RunState } from '../run/state.ts';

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

export class FileLedger {
  static open(options: LedgerOptions): Promise<FileLedger>;
  static open(): Promise<FileLedger> {
    return Promise.reject(new Error('not implemented'));
  }

  appendMachine(runId: string, draft: EventDraft): Promise<AppendResult>;
  appendMachine(): Promise<AppendResult> {
    return Promise.reject(new Error('not implemented'));
  }

  appendHuman(runId: string, draft: EventDraft): Promise<AppendResult>;
  appendHuman(): Promise<AppendResult> {
    return Promise.reject(new Error('not implemented'));
  }

  read(runId: string): Promise<ReadResult>;
  read(): Promise<ReadResult> {
    return Promise.reject(new Error('not implemented'));
  }

  recover(runId: string): Promise<RecoverResult>;
  recover(): Promise<RecoverResult> {
    return Promise.reject(new Error('not implemented'));
  }
}
