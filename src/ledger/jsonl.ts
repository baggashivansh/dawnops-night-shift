import { RunError, validateEvent, type RunEvent } from '../run/events.ts';
import { LedgerError } from './errors.ts';

export const MAX_LINE_BYTES = 8193;
export const MAX_EVENTS_PER_RUN = 1000;
export const MAX_LEDGER_BYTES = 8 * 1024 * 1024;

export function serializeEvent(event: RunEvent): string {
  const { schemaVersion, eventId, runId, sequence, type, timestamp, payload } = event;
  return JSON.stringify({ schemaVersion, eventId, runId, sequence, type, timestamp, payload }) + '\n';
}

function parseLine(bytes: Uint8Array, line: number, runId: string): RunEvent {
  if (!bytes.length || bytes.length + 1 > MAX_LINE_BYTES || line > MAX_EVENTS_PER_RUN) {
    throw new LedgerError('LEDGER_CORRUPT', { line });
  }
  try {
    // Preserve a BOM so JSON.parse rejects it rather than silently stripping it.
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    const value: unknown = JSON.parse(text);
    if (JSON.stringify(value) !== text) throw new LedgerError('LEDGER_CORRUPT', { line });
    const event = validateEvent(value);
    if (event.runId !== runId) throw new LedgerError('LEDGER_CORRUPT', { line });
    return event;
  } catch (error) {
    if (error instanceof RunError) {
      throw new LedgerError('LEDGER_CORRUPT', { line, runErrorCode: error.code });
    }
    throw new LedgerError('LEDGER_CORRUPT', { line });
  }
}

export function parseLedger(bytes: Uint8Array, expectedRunId: string): {
  events: readonly RunEvent[];
  committedBytes: number;
  tornTail: { offset: number; bytes: number } | null;
} {
  if (bytes.length > MAX_LEDGER_BYTES) throw new LedgerError('LEDGER_CORRUPT');
  const events: RunEvent[] = [];
  let committedBytes = 0;
  for (;;) {
    const end = bytes.indexOf(10, committedBytes);
    if (end < 0) break;
    events.push(parseLine(bytes.subarray(committedBytes, end), events.length + 1, expectedRunId));
    committedBytes = end + 1;
  }
  const remaining = bytes.length - committedBytes;
  const tornTail = remaining ? { offset: committedBytes, bytes: remaining } : null;
  return { events, committedBytes, tornTail };
}
