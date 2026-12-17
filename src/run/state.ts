import type { Signal, Verified } from './events.ts';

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

export const applyEvent: (state: RunState | null, input: unknown) => RunState = () => {
  throw new Error('not implemented');
};

export const replay: (events: readonly unknown[]) => RunState = () => {
  throw new Error('not implemented');
};
