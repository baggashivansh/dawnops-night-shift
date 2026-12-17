import type { RunEvent } from '../run/events.ts';

export const MAX_LINE_BYTES = 8193;
export const MAX_EVENTS_PER_RUN = 1000;
export const MAX_LEDGER_BYTES = 8 * 1024 * 1024;

export function serializeEvent(event: RunEvent): string;
export function serializeEvent(): string {
  throw new Error('not implemented');
}

export function parseLedger(bytes: Uint8Array, expectedRunId: string): {
  events: readonly RunEvent[];
  committedBytes: number;
  tornTail: { offset: number; bytes: number } | null;
};
export function parseLedger(): never {
  throw new Error('not implemented');
}
