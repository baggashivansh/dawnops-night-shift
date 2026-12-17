export type StageOutcome<T> = ({ outcome: 'ok' } & T)
  | { outcome: 'failed'; reasonCode: string } | { outcome: 'blocked'; reasonCode: string };
export interface StageContext { runId: string; attempt: number; blockCycles: number }
export interface Stages {
  investigate(ctx: StageContext): Promise<{ outcome: 'issue'; evidenceDigest: string }
    | { outcome: 'clean'; evidenceDigest: string } | { outcome: 'escalate'; reasonCode: string }
    | { outcome: 'blocked'; reasonCode: string }>;
  plan(ctx: StageContext): Promise<StageOutcome<{ planDigest: string }>>;
  implement(ctx: StageContext): Promise<StageOutcome<{ candidateSha: string }>>;
  verify(ctx: StageContext & { candidateSha: string }): Promise<StageOutcome<{ evidenceDigest: string }>>;
}
export type Scenario = 'happy' | 'verify-fails-once' | 'attempts-exhausted' | 'blocked-then-ok'
  | 'escalate' | 'clean' | 'stage-throws' | 'invalid-output';
import { createHash } from 'node:crypto';

function digest(step: string, ctx: StageContext) {
  return createHash('sha256').update(`stub-${step}:${ctx.runId}:${String(ctx.attempt)}`).digest('hex');
}

export function createStubStages(scenario: Scenario): Stages {
  return {
    investigate(ctx) {
      if (scenario === 'escalate') return Promise.resolve({ outcome: 'escalate', reasonCode: 'NEEDS_HUMAN_TRIAGE' });
      return Promise.resolve({ outcome: scenario === 'clean' ? 'clean' : 'issue', evidenceDigest: digest('investigate', ctx) });
    },
    plan: ctx => Promise.resolve({ outcome: 'ok', planDigest: digest('plan', ctx) }),
    implement(ctx) {
      if (scenario === 'stage-throws') return Promise.reject(new Error('stub'));
      if (scenario === 'blocked-then-ok' && !ctx.blockCycles) {
        return Promise.resolve({ outcome: 'blocked', reasonCode: 'TOOL_UNAVAILABLE' });
      }
      const candidateSha = scenario === 'invalid-output' ? 'invalid' : digest('candidate', ctx).slice(0, 40);
      return Promise.resolve({ outcome: 'ok', candidateSha });
    },
    verify(ctx) {
      if (scenario === 'attempts-exhausted' || (scenario === 'verify-fails-once' && ctx.attempt === 1)) {
        return Promise.resolve({ outcome: 'failed', reasonCode: 'TESTS_FAILED' });
      }
      return Promise.resolve({ outcome: 'ok', evidenceDigest: digest('verify', ctx) });
    },
  };
}
