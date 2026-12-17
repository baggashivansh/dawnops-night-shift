import { types } from 'node:util';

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

const MAX_EVENT_BYTES = 8192;
type Check = (value: unknown) => boolean;
type Schema = Record<string, Check>;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !types.isProxy(value) && !Array.isArray(value);
}

function matches(value: unknown, schema: Schema): boolean {
  return record(value) && Object.keys(value).length === Object.keys(schema).length
    && Object.entries(schema).every(([key, check]) => Object.hasOwn(value, key) && check(value[key]));
}

function text(pattern: RegExp): Check {
  return value => typeof value === 'string' && pattern.test(value);
}

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

const signal = {
  kind: text(/^[A-Za-z][A-Za-z0-9_-]{0,63}$/),
  ref: text(/^[A-Za-z0-9._:/@#-]{1,200}$/),
};
const reserved = /^(system|dawnops|omega|tirion|machine|bot|auto|automation|workflow)$/i;
const actor: Check = value => typeof value === 'string'
  && /^[A-Za-z0-9][A-Za-z0-9._@-]{0,63}$/.test(value) && !reserved.test(value);
const reasonCode = text(/^[A-Z][A-Z0-9_]{1,63}$/);
const candidateSha = text(/^[a-f0-9]{40}(?:[a-f0-9]{24})?$/);
const evidenceDigest = text(/^[a-f0-9]{64}$/);
const attempt = positive;
const schemas: Record<EventType, Schema> = {
  RUN_CREATED: {
    signal: value => matches(value, signal),
    maxAttempts: value => positive(value) && value <= 5,
  },
  INVESTIGATION_STARTED: {},
  INVESTIGATION_COMPLETED: { evidenceDigest },
  NO_ISSUE_FOUND: { evidenceDigest },
  PLAN_CREATED: { planDigest: evidenceDigest },
  IMPLEMENTATION_STARTED: { attempt },
  IMPLEMENTATION_COMPLETED: { attempt, candidateSha },
  IMPLEMENTATION_FAILED: { attempt, reasonCode },
  VERIFICATION_STARTED: { attempt, candidateSha },
  VERIFICATION_PASSED: { attempt, candidateSha, evidenceDigest },
  VERIFICATION_FAILED: { attempt, candidateSha, reasonCode },
  HUMAN_APPROVED: { actor, candidateSha, evidenceDigest },
  HUMAN_REJECTED: { actor, candidateSha, evidenceDigest, reasonCode },
  RUN_ESCALATED: { reasonCode },
  RUN_BLOCKED: { reasonCode },
  RUN_RESUMED: { actor },
  RUN_FAILED: { reasonCode },
  RUN_CANCELLED: { actor, reasonCode },
};

const checkRunId = text(/^[a-z0-9][a-z0-9-]{7,63}$/);
export function isRunId(value: unknown): value is string {
  return checkRunId(value);
}

const envelope: Schema = {
  schemaVersion: value => value === 1,
  eventId: text(/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/),
  runId: isRunId,
  sequence: positive,
  timestamp: value => typeof value === 'string'
    && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value,
  type: value => typeof value === 'string',
  payload: record,
};

function known(type: string): type is EventType {
  return Object.hasOwn(schemas, type);
}

// Read data descriptors once, without invoking accessors or inherited toJSON hooks.
function snapshot(input: unknown): unknown {
  let remaining = MAX_EVENT_BYTES;
  const ancestors = new Set<object>();
  function copy(value: unknown): unknown {
    remaining -= typeof value === 'string' ? value.length : 1;
    if (remaining < 0) throw new RunError('MALFORMED_EVENT');
    if (value === null || typeof value === 'boolean'
      || typeof value === 'string' || typeof value === 'number') return value;
    if (!record(value) || ancestors.has(value)) throw new RunError('MALFORMED_EVENT');
    ancestors.add(value);
    const entries: [string, unknown][] = [];
    for (const key of Reflect.ownKeys(value)) {
      const field = Object.getOwnPropertyDescriptor(value, key);
      if (typeof key !== 'string' || !field?.enumerable || !Object.hasOwn(field, 'value')) {
        throw new RunError('MALFORMED_EVENT');
      }
      remaining -= key.length;
      entries.push([key, copy(field.value)]);
    }
    ancestors.delete(value);
    return Object.fromEntries(entries);
  }
  return copy(input);
}

const secret = /(?<![A-Za-z0-9])(?:gh[pousr]_[A-Za-z0-9]{30,}|sk-[A-Za-z0-9_-]{20,}|AKIA[A-Z0-9]{16,})|-----BEGIN|eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;

export function validateEvent(input: unknown): RunEvent {
  let sequence: number | undefined;
  let event: unknown;
  let json: string;
  try {
    if (record(input)) {
      const raw: unknown = Object.getOwnPropertyDescriptor(input, 'sequence')?.value;
      if (positive(raw)) sequence = raw;
    }
    event = snapshot(input);
    json = JSON.stringify(event);
  } catch {
    throw new RunError('MALFORMED_EVENT', sequence);
  }
  if (Buffer.byteLength(json) > MAX_EVENT_BYTES || !record(event)) {
    throw new RunError('MALFORMED_EVENT', sequence);
  }
  if (secret.test(json)) throw new RunError('SECRET_SHAPED_VALUE', sequence);
  if (!Object.hasOwn(event, 'type') || typeof event.type !== 'string') {
    throw new RunError('MALFORMED_EVENT', sequence);
  }
  if (!known(event.type)) throw new RunError('UNKNOWN_EVENT_TYPE', sequence);
  if (!matches(event, envelope) || !matches(event.payload, schemas[event.type])) {
    throw new RunError('MALFORMED_EVENT', sequence);
  }
  return event as RunEvent;
}
