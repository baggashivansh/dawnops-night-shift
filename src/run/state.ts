import { RunError, validateEvent, type Signal, type Verified } from './events.ts';
import { transition } from './transitions.ts';

export type ActiveStatus = 'QUEUED' | 'INVESTIGATING' | 'PLANNED' | 'IMPLEMENTING' | 'VERIFYING';
export type RunStatus = ActiveStatus | 'BLOCKED' | 'AWAITING_REVIEW' | 'SUCCEEDED'
  | 'CLEAN' | 'ESCALATED' | 'FAILED' | 'REJECTED' | 'CANCELLED';
export type InFlight = Readonly<{ step: 'investigation' }>
  | Readonly<{ step: 'implementation' | 'verification'; attempt: number }>;
export type Decision = Verified & Readonly<{
  kind: 'APPROVED' | 'REJECTED'; actor: string; at: string;
}>;

export interface RunState {
  readonly runId: string;
  readonly status: RunStatus;
  readonly terminal: boolean;
  readonly lastSequence: number;
  readonly eventIds: readonly string[];
  readonly signal: Signal;
  readonly maxAttempts: number;
  readonly attemptsStarted: number;
  readonly inFlight: InFlight | null;
  readonly investigationCompleted: boolean;
  readonly planDigest: string | null;
  readonly candidate: Readonly<{ attempt: number; sha: string }> | null;
  readonly verified: Verified | null;
  readonly blocked: Readonly<{ from: ActiveStatus; reasonCode: string }> | null;
  readonly terminalReasonCode: string | null;
  readonly decision: Decision | null;
}

export function applyEvent(state: RunState | null, input: unknown): RunState {
  const event = validateEvent(input);
  const { sequence, runId, eventId } = event;
  if (state && state.runId !== runId) throw new RunError('RUN_ID_MISMATCH', sequence);
  if (sequence !== (state?.lastSequence ?? 0) + 1) {
    throw new RunError('SEQUENCE_VIOLATION', sequence);
  }
  if (state?.eventIds.includes(eventId)) throw new RunError('DUPLICATE_EVENT_ID', sequence);

  const next = transition(state, event);
  const snapshot = structuredClone({
    ...next, runId, lastSequence: sequence, eventIds: [...(state?.eventIds ?? []), eventId],
  });
  // All nested records and the ID array contain primitives only.
  for (const value of Object.values(snapshot)) Object.freeze(value);
  return Object.freeze(snapshot);
}

export function replay(events: readonly unknown[]): RunState {
  let state: RunState | null = null;
  if (!Array.isArray(events)) throw new RunError('MALFORMED_EVENT');
  for (let i = 0; i < events.length; i++) {
    const field = Object.getOwnPropertyDescriptor(events, i);
    if (!field || !Object.hasOwn(field, 'value')) throw new RunError('MALFORMED_EVENT');
    state = applyEvent(state, field.value);
  }
  if (!state) throw new RunError('EMPTY_HISTORY');
  return state;
}
