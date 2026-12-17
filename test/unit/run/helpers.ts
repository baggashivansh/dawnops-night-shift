import assert from 'node:assert/strict';
import { RunError, type EventType, type Payloads, type RunErrorCode } from '../../../src/run/events.ts';
import type { RunStatus } from '../../../src/run/state.ts';

export const A = 'a'.repeat(40);
export const B = 'b'.repeat(64);
export const D = 'c'.repeat(64);
export const E = 'd'.repeat(64);
export const timestamp = '2028-02-29T23:59:59.999Z';
const human = { actor: 'Ada' };
const reason = { reasonCode: 'TEST_FAILURE' };
const candidate = { attempt: 1, candidateSha: A };
const review = { ...human, candidateSha: A, evidenceDigest: D };
export const payloads = {
  RUN_CREATED: { signal: { kind: 'ci', ref: 'org/repo#1' }, maxAttempts: 2 },
  INVESTIGATION_STARTED: {},
  INVESTIGATION_COMPLETED: { evidenceDigest: E },
  NO_ISSUE_FOUND: { evidenceDigest: E },
  PLAN_CREATED: { planDigest: E },
  IMPLEMENTATION_STARTED: { attempt: 1 },
  IMPLEMENTATION_COMPLETED: candidate,
  IMPLEMENTATION_FAILED: { attempt: 1, ...reason },
  VERIFICATION_STARTED: candidate,
  VERIFICATION_PASSED: { ...candidate, evidenceDigest: D },
  VERIFICATION_FAILED: { ...candidate, ...reason },
  HUMAN_APPROVED: review,
  HUMAN_REJECTED: { ...review, ...reason },
  RUN_ESCALATED: reason,
  RUN_BLOCKED: { reasonCode: 'NO_AUTH' },
  RUN_RESUMED: human,
  RUN_FAILED: reason,
  RUN_CANCELLED: { ...human, ...reason },
} satisfies Payloads;
export const types = Object.keys(payloads) as EventType[];
export function event(type: EventType, sequence = 1, patch: Record<string, unknown> = {}) {
  return { schemaVersion: 1, runId: 'run-0001', eventId: `id-${String(sequence)}`,
    sequence, type, timestamp, payload: { ...structuredClone(payloads[type]), ...patch } };
}
export function history(path: readonly EventType[]) {
  return path.map((type, i) => event(type, i + 1));
}
const queued: EventType[] = ['RUN_CREATED'];
const investigating: EventType[] = [...queued, 'INVESTIGATION_STARTED'];
export const investigated: EventType[] = [...investigating, 'INVESTIGATION_COMPLETED'];
const planned: EventType[] = [...investigated, 'PLAN_CREATED'];
const implementing: EventType[] = [...planned, 'IMPLEMENTATION_STARTED'];
export const pending: EventType[] = [...implementing, 'IMPLEMENTATION_COMPLETED'];
const verifying: EventType[] = [...pending, 'VERIFICATION_STARTED'];
const reviewable: EventType[] = [...verifying, 'VERIFICATION_PASSED'];
export const paths: Record<RunStatus, EventType[]> = {
  QUEUED: queued, INVESTIGATING: investigating, PLANNED: planned, IMPLEMENTING: implementing,
  VERIFYING: verifying, AWAITING_REVIEW: reviewable, SUCCEEDED: [...reviewable, 'HUMAN_APPROVED'],
  CLEAN: [...investigating, 'NO_ISSUE_FOUND'], ESCALATED: [...planned, 'RUN_ESCALATED'],
  BLOCKED: [...verifying, 'RUN_BLOCKED'], FAILED: [...queued, 'RUN_FAILED'],
  REJECTED: [...reviewable, 'HUMAN_REJECTED'], CANCELLED: [...queued, 'RUN_CANCELLED'],
};
export function rejects(fn: () => unknown, code: RunErrorCode, sequence?: number) {
  assert.throws(fn, (error: unknown) => {
    assert.ok(error instanceof RunError);
    assert.equal(error.code, code);
    if (sequence !== undefined) assert.equal(error.sequence, sequence);
    return true;
  });
}
