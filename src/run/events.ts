type Evidence = Readonly<{ evidenceDigest: string }>;
type Reason = Readonly<{ reasonCode: string }>;
type Attempt = Readonly<{ attempt: number }>;
type Candidate = Readonly<{ candidateSha: string }>;
type Human = Readonly<{ actor: string }>;
export type Signal = Readonly<{ kind: string; ref: string }>;
export type Verified = Candidate & Evidence;

export interface Payloads {
  RUN_CREATED: Readonly<{ signal: Signal; maxAttempts: number }>;
  INVESTIGATION_STARTED: Record<string, never>;
  INVESTIGATION_COMPLETED: Evidence;
  NO_ISSUE_FOUND: Evidence;
  PLAN_CREATED: Readonly<{ planDigest: string }>;
  IMPLEMENTATION_STARTED: Attempt;
  IMPLEMENTATION_COMPLETED: Attempt & Candidate;
  IMPLEMENTATION_FAILED: Attempt & Reason;
  VERIFICATION_STARTED: Attempt & Candidate;
  VERIFICATION_PASSED: Attempt & Verified;
  VERIFICATION_FAILED: Attempt & Candidate & Reason;
  HUMAN_APPROVED: Human & Verified;
  HUMAN_REJECTED: Human & Verified & Reason;
  RUN_ESCALATED: Reason;
  RUN_BLOCKED: Reason;
  RUN_RESUMED: Human;
  RUN_FAILED: Reason;
  RUN_CANCELLED: Human & Reason;
}

export type EventType = keyof Payloads;
export type RunEvent = {
  [K in EventType]: Readonly<{
    schemaVersion: 1;
    eventId: string;
    runId: string;
    sequence: number;
    timestamp: string;
    type: K;
    payload: Payloads[K];
  }>
}[EventType];

export const HUMAN_EVENT_TYPES: ReadonlySet<EventType> = new Set<EventType>([
  'HUMAN_APPROVED', 'HUMAN_REJECTED', 'RUN_RESUMED', 'RUN_CANCELLED',
]);

export type RunErrorCode = 'EMPTY_HISTORY' | 'MALFORMED_EVENT' | 'UNKNOWN_EVENT_TYPE'
  | 'SECRET_SHAPED_VALUE' | 'SEQUENCE_VIOLATION' | 'RUN_ID_MISMATCH'
  | 'DUPLICATE_EVENT_ID' | 'ILLEGAL_TRANSITION' | 'CANDIDATE_MISMATCH';

export class RunError extends Error {
  readonly code: RunErrorCode;
  readonly sequence: number | undefined;

  constructor(code: RunErrorCode, sequence?: number) {
    super(code);
    this.code = code;
    this.sequence = sequence;
  }
}

export const validateEvent: (input: unknown) => RunEvent = () => {
  throw new Error('not implemented');
};
