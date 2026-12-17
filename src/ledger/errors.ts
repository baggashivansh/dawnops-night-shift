import type { RunErrorCode } from '../run/events.ts';

export type LedgerErrorCode = 'INVALID_RUN_ID' | 'UNSAFE_PATH' | 'LEDGER_NOT_FOUND'
  | 'LEDGER_CORRUPT' | 'TORN_TAIL' | 'REPLAY_FAILED' | 'EVENT_REJECTED'
  | 'IDEMPOTENCY_CONFLICT' | 'WRONG_APPEND_PATH' | 'LOCKED' | 'LEDGER_FULL' | 'IO_ERROR';

export class LedgerError extends Error {
  readonly code: LedgerErrorCode;
  readonly errno: string | undefined;
  readonly line: number | undefined;
  readonly runErrorCode: RunErrorCode | undefined;

  constructor(code: LedgerErrorCode, details?: { line?: number; runErrorCode?: RunErrorCode; cause?: unknown }) {
    super(code);
    const cause = details?.cause;
    this.errno = cause !== null && typeof cause === 'object' && 'code' in cause && typeof cause.code === 'string'
      ? cause.code : undefined;
    this.code = code;
    this.line = details?.line;
    this.runErrorCode = details?.runErrorCode;
  }
}
