import { LedgerError } from '../ledger/errors.ts';
import type { EventDraft, ReadResult } from '../ledger/ledger.ts';
import type { RunState } from '../run/state.ts';
import type { RunInput, WorkflowDeps } from './workflow.ts';

export function halted(state: RunState, stopAt?: WorkflowDeps['stopAt']) {
  return state.status === stopAt || state.terminal || state.status === 'BLOCKED' || state.status === 'AWAITING_REVIEW';
}

function context({ state, events }: ReadResult, attempt = 1) {
  return { runId: state.runId, attempt, blockCycles: events.filter(e => e.type === 'RUN_BLOCKED').length };
}

type Stop = 'RUN_BLOCKED' | 'RUN_FAILED' | 'RUN_ESCALATED';
type Draft = Omit<EventDraft, 'eventId'>;

export function makeSteps(deps: WorkflowDeps, id: string, input?: RunInput) {
  const { ledger, stages, hooks, effects } = deps;
  const read = () => ledger.read(id);
  let reachedReview = false;
  const append = (suffix: string, draft: Draft) => ledger.appendMachine(id, { eventId: `${id}:${suffix}`, ...draft });

  async function create() {
    try {
      const { state } = await read();
      if (input && (state.maxAttempts !== input.maxAttempts || state.signal.kind !== input.signal.kind
        || state.signal.ref !== input.signal.ref)) throw new LedgerError('IDEMPOTENCY_CONFLICT');
      return;
    } catch (error) {
      if (!(error instanceof LedgerError && error.code === 'LEDGER_NOT_FOUND' && input)) throw error;
    }
    await hooks?.at('before-step', 'create');
    await append('created', { type: 'RUN_CREATED', payload: { signal: input.signal, maxAttempts: input.maxAttempts } });
    await hooks?.at('after-step-completed', 'create');
  }

  async function terminal(type: Stop, reasonCode: string) {
    const history = await read();
    if (halted(history.state)) return;
    const ordinal = type === 'RUN_BLOCKED' ? `:${String(context(history).blockCycles + 1)}` : '';
    await hooks?.at('before-step', 'terminal');
    try {
      await append(`terminal:${type}${ordinal}`, { type, payload: { reasonCode } });
    } catch (error) {
      if (!(error instanceof LedgerError && error.code === 'EVENT_REJECTED')) throw error;
      await append('terminal:RUN_FAILED', { type: 'RUN_FAILED', payload: { reasonCode: 'STAGE_OUTPUT_INVALID' } });
    }
    await hooks?.at('after-step-completed', 'terminal');
  }

  async function effect<T>(key: string, start: Draft | null, produce: () => Promise<T>) {
    await hooks?.at('before-step', key);
    if (start) {
      await append(`${key}:started`, start);
      await hooks?.at('after-step-started', key);
    }
    const result = await effects.perform(key, async () => {
      try { return await produce(); } catch (error) {
        if (error instanceof LedgerError) throw error;
        return { outcome: 'blocked' as const, reasonCode: 'STAGE_ERROR' };
      }
    });
    await hooks?.at('after-effect', key);
    return result;
  }

  async function complete(key: string, suffix: string, draft: Draft) {
    try {
      const result = await append(`${key}:${suffix}`, draft);
      reachedReview = result.state.status === 'AWAITING_REVIEW' && !result.duplicate;
    } catch (error) {
      if (!(error instanceof LedgerError && error.code === 'EVENT_REJECTED')) throw error;
      return terminal('RUN_FAILED', 'STAGE_OUTPUT_INVALID');
    }
    await hooks?.at('after-step-completed', key);
  }

  async function investigate() {
    const history = await read();
    if (halted(history.state) || history.state.investigationCompleted) return;
    const r = await effect('investigate', { type: 'INVESTIGATION_STARTED', payload: {} },
      () => stages.investigate(context(history)));
    if (r.outcome === 'blocked') return terminal('RUN_BLOCKED', r.reasonCode);
    if (r.outcome === 'escalate') return terminal('RUN_ESCALATED', r.reasonCode);
    const clean = r.outcome === 'clean';
    await complete('investigate', clean ? 'clean' : 'completed', {
      type: clean ? 'NO_ISSUE_FOUND' : 'INVESTIGATION_COMPLETED', payload: { evidenceDigest: r.evidenceDigest },
    });
  }

  async function plan() {
    const history = await read();
    if (halted(history.state) || history.state.planDigest) return;
    const r = await effect('plan', null, () => stages.plan(context(history)));
    if (r.outcome !== 'ok') return terminal(r.outcome === 'blocked' ? 'RUN_BLOCKED' : 'RUN_FAILED', r.reasonCode);
    await complete('plan', 'created', { type: 'PLAN_CREATED', payload: { planDigest: r.planDigest } });
  }

  async function implement(history: ReadResult, attempt: number) {
    const key = `implement:${String(attempt)}`;
    const r = await effect(key, { type: 'IMPLEMENTATION_STARTED', payload: { attempt } },
      () => stages.implement(context(history, attempt)));
    if (r.outcome === 'blocked') return terminal('RUN_BLOCKED', r.reasonCode);
    if (r.outcome === 'failed') return complete(key, 'failed', {
      type: 'IMPLEMENTATION_FAILED', payload: { attempt, reasonCode: r.reasonCode },
    });
    await complete(key, 'completed', { type: 'IMPLEMENTATION_COMPLETED', payload: { attempt, candidateSha: r.candidateSha } });
  }

  async function verify(history: ReadResult, attempt: number, candidateSha: string) {
    const key = `verify:${String(attempt)}`;
    const binding = { attempt, candidateSha };
    if (deps.stopAt === 'VERIFYING') {
      await append(`${key}:started`, { type: 'VERIFICATION_STARTED', payload: binding });
      return;
    }
    const r = await effect(key, { type: 'VERIFICATION_STARTED', payload: binding },
      () => stages.verify({ ...context(history, attempt), candidateSha }));
    if (r.outcome === 'blocked') return terminal('RUN_BLOCKED', r.reasonCode);
    if (r.outcome === 'failed') return complete(key, 'failed', {
      type: 'VERIFICATION_FAILED', payload: { ...binding, reasonCode: r.reasonCode },
    });
    await complete(key, 'passed', { type: 'VERIFICATION_PASSED', payload: { ...binding, evidenceDigest: r.evidenceDigest } });
  }

  async function execute() {
    for (;;) {
      const history = await read();
      const { state } = history;
      if (halted(state, deps.stopAt)) return;
      if (state.candidate) await verify(history, state.candidate.attempt, state.candidate.sha);
      else {
        const attempt = state.attemptsStarted + (state.inFlight ? 0 : 1);
        if (attempt > state.maxAttempts) return terminal('RUN_FAILED', 'ATTEMPTS_EXHAUSTED');
        await implement(history, attempt);
      }
    }
  }

  async function finalize() {
    if ((await read()).state.status === 'AWAITING_REVIEW' && reachedReview) await hooks?.at('awaiting-review', 'finalize');
  }
  return { create, investigate, plan, execute, finalize };
}
