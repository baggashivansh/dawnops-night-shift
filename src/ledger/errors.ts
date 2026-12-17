import type { RunErrorCode } from '../run/events.ts';

export type LedgerErrorCode = 'INVALID_RUN_ID' | 'UNSAFE_PATH' | 'LEDGER_NOT_FOUND'
  | 'LEDGER_CORRUPT' | 'TORN_TAIL' | 'REPLAY_FAILED' | 'EVENT_REJECTED'
  | 'IDEMPOTENCY_CONFLICT' | 'WRONG_APPEND_PATH' | 'LOCKED' | 'LEDGER_FULL' | 'IO_ERROR';

export class LedgerError extends Error {
  readonly code: LedgerErrorCode;
  readonly line: number | undefined;
  readonly runErrorCode: RunErrorCode | undefined;

  constructor(code: LedgerErrorCode, details?: { line?: number; runErrorCode?: RunErrorCode; cause?: unknown }) {
    super(code, details);
    this.code = code;
    this.line = details?.line;
    this.runErrorCode = details?.runErrorCode;
  }
}
