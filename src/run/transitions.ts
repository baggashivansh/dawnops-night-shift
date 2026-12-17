import { RunError, type EventType, type Payloads, type RunEvent, type Verified } from './events.ts';
import type { ActiveStatus, Decision, RunState, RunStatus } from './state.ts';

type Context = Omit<RunState, 'runId' | 'lastSequence' | 'eventIds'>;
type Existing = Exclude<EventType, 'RUN_CREATED'>;
interface Rule<P> {
  from: readonly RunStatus[];
  guard?: (state: RunState, payload: P) => boolean;
  binds?: (state: RunState, payload: P) => boolean;
  effect: (state: RunState, payload: P, time: string) => Partial<Context> & { status: RunStatus };
}

const underway: readonly ActiveStatus[] = ['INVESTIGATING', 'PLANNED', 'IMPLEMENTING', 'VERIFYING'];
const active: readonly ActiveStatus[] = ['QUEUED', ...underway];
const investigating = (s: RunState) => s.inFlight?.step === 'investigation';
const verifying = (s: RunState) => s.inFlight?.step === 'verification';
function implementing(s: RunState, p: Payloads['IMPLEMENTATION_STARTED']) {
  return s.inFlight?.step === 'implementation' && s.inFlight.attempt === p.attempt;
}
function candidateMatches(s: RunState, p: Payloads['VERIFICATION_STARTED']) {
  return s.candidate?.attempt === p.attempt && s.candidate.sha === p.candidateSha;
}
function verifiedMatches(s: RunState, p: Verified) {
  return s.verified?.candidateSha === p.candidateSha && s.verified.evidenceDigest === p.evidenceDigest;
}
function finish(status: RunStatus, terminalReasonCode: string | null = null) {
  return { status, terminal: true, inFlight: null, terminalReasonCode };
}
function decision(kind: Decision['kind'], p: Payloads['HUMAN_APPROVED'], at: string): Decision {
  return { kind, actor: p.actor, candidateSha: p.candidateSha, evidenceDigest: p.evidenceDigest, at };
}

const rules: { [K in Existing]: Rule<Payloads[K]> } & {
  RUN_CREATED: { from: null; effect: (p: Payloads['RUN_CREATED']) => Context };
} = {
  RUN_CREATED: {
    from: null,
    effect: p => ({
      ...p, status: 'QUEUED', terminal: false, attemptsStarted: 0, inFlight: null,
      investigationCompleted: false, planDigest: null, candidate: null, verified: null,
      blocked: null, terminalReasonCode: null, decision: null,
    }),
  },
  INVESTIGATION_STARTED: {
    from: ['QUEUED'],
    effect: () => ({ status: 'INVESTIGATING', inFlight: { step: 'investigation' } }),
  },
  INVESTIGATION_COMPLETED: {
    from: ['INVESTIGATING'], guard: investigating,
    effect: () => ({ status: 'INVESTIGATING', inFlight: null, investigationCompleted: true }),
  },
  NO_ISSUE_FOUND: {
    from: ['INVESTIGATING'], guard: investigating,
    effect: () => finish('CLEAN'),
  },
  PLAN_CREATED: {
    from: ['INVESTIGATING'], guard: s => s.investigationCompleted,
    effect: (_, p) => ({ status: 'PLANNED', planDigest: p.planDigest }),
  },
  IMPLEMENTATION_STARTED: {
    from: ['PLANNED', 'IMPLEMENTING'],
    guard: (s, p) => !s.inFlight && !s.candidate
      && p.attempt === s.attemptsStarted + 1 && p.attempt <= s.maxAttempts,
    effect: (_, p) => ({
      status: 'IMPLEMENTING', attemptsStarted: p.attempt,
      inFlight: { step: 'implementation', attempt: p.attempt },
    }),
  },
  IMPLEMENTATION_COMPLETED: {
    from: ['IMPLEMENTING'], guard: implementing,
    effect: (_, p) => ({
      status: 'IMPLEMENTING', inFlight: null, candidate: { attempt: p.attempt, sha: p.candidateSha },
    }),
  },
  IMPLEMENTATION_FAILED: {
    from: ['IMPLEMENTING'], guard: implementing,
    effect: () => ({ status: 'IMPLEMENTING', inFlight: null, candidate: null }),
  },
  VERIFICATION_STARTED: {
    from: ['IMPLEMENTING'], guard: s => s.candidate !== null, binds: candidateMatches,
    effect: (_, p) => ({ status: 'VERIFYING', inFlight: { step: 'verification', attempt: p.attempt } }),
  },
  VERIFICATION_FAILED: {
    from: ['VERIFYING'], guard: verifying, binds: candidateMatches,
    effect: () => ({ status: 'IMPLEMENTING', inFlight: null, candidate: null }),
  },
  VERIFICATION_PASSED: {
    from: ['VERIFYING'], guard: verifying, binds: candidateMatches,
    effect: (_, p) => ({
      status: 'AWAITING_REVIEW', inFlight: null,
      verified: { candidateSha: p.candidateSha, evidenceDigest: p.evidenceDigest },
    }),
  },
  HUMAN_APPROVED: {
    from: ['AWAITING_REVIEW'], binds: verifiedMatches,
    effect: (_, p, at) => ({ ...finish('SUCCEEDED'), decision: decision('APPROVED', p, at) }),
  },
  HUMAN_REJECTED: {
    from: ['AWAITING_REVIEW'], binds: verifiedMatches,
    effect: (_, p, at) => ({ ...finish('REJECTED', p.reasonCode), decision: decision('REJECTED', p, at) }),
  },
  RUN_ESCALATED: { from: underway, effect: (_, p) => finish('ESCALATED', p.reasonCode) },
  RUN_FAILED: { from: active, effect: (_, p) => finish('FAILED', p.reasonCode) },
  RUN_BLOCKED: {
    from: active,
    effect: (s, p) => ({
      status: 'BLOCKED', blocked: { from: s.status as ActiveStatus, reasonCode: p.reasonCode },
    }),
  },
  RUN_RESUMED: {
    from: ['BLOCKED'], guard: s => s.blocked !== null,
    effect: s => ({ status: s.blocked?.from ?? s.status, blocked: null }),
  },
  RUN_CANCELLED: {
    from: [...active, 'BLOCKED', 'AWAITING_REVIEW'],
    effect: (_, p) => finish('CANCELLED', p.reasonCode),
  },
};

function advance<K extends Existing>(state: RunState, type: K, payload: Payloads[K], event: RunEvent): Context {
  const existing: { [T in Existing]: Rule<Payloads[T]> } = rules;
  const rule = existing[type];
  if (!rule.from.includes(state.status) || rule.guard?.(state, payload) === false) {
    throw new RunError('ILLEGAL_TRANSITION', event.sequence);
  }
  if (rule.binds?.(state, payload) === false) {
    throw new RunError('CANDIDATE_MISMATCH', event.sequence);
  }
  return { ...state, ...rule.effect(state, payload, event.timestamp) };
}

export function transition(state: RunState | null, event: RunEvent): Context {
  if (event.type === 'RUN_CREATED') {
    const rule = rules.RUN_CREATED;
    if (state !== rule.from) throw new RunError('ILLEGAL_TRANSITION', event.sequence);
    return rule.effect(event.payload);
  }
  if (!state) throw new RunError('ILLEGAL_TRANSITION', event.sequence);
  return advance(state, event.type, event.payload, event);
}
