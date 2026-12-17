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
export function createStubStages(scenario: Scenario): Stages;
export function createStubStages(): Stages {
  throw new Error('not implemented');
}
