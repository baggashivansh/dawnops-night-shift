import type { FileLedger } from '../ledger/ledger.ts';
import type { RunState } from '../run/state.ts';
import type { CheckpointStore } from './checkpoint.ts';
import type { EffectStore } from './effects.ts';
import type { FaultHooks } from './hooks.ts';
import type { Stages } from './stages.ts';

export interface WorkflowDeps {
  ledger: FileLedger;
  effects: EffectStore;
  checkpoints: CheckpointStore;
  stages: Stages;
  hooks?: FaultHooks;
}
export interface RunInput { runId: string; signal: { kind: string; ref: string }; maxAttempts: number }
export interface RunOutcome {
  state: RunState;
  halted: boolean;
  omega: { status: string; resumedFromCheckpoint: boolean };
}
export const startRun: (deps: WorkflowDeps, input: RunInput) => Promise<RunOutcome> =
  () => Promise.reject(new Error('not implemented'));
export const resumeRun: (deps: WorkflowDeps, runId: string) => Promise<RunOutcome> =
  () => Promise.reject(new Error('not implemented'));
