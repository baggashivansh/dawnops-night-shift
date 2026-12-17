import { AgentWorkflowRunner, defineWorkflow, inputStep, OmegaRuntime, outputStep, ProviderRegistry,
  tool, toolStep, ToolRegistry, workflowGraphFingerprint, type AgentWorkflowCheckpoint } from '@future-agi/omega-core';
import { halted, makeSteps } from './steps.ts';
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
  stopAt?: 'PLANNED' | 'VERIFYING';
}
export interface RunInput { runId: string; signal: { kind: string; ref: string }; maxAttempts: number }
export interface RunOutcome {
  state: RunState;
  halted: boolean;
  omega: { status: string; resumedFromCheckpoint: boolean };
}
const names = ['create', 'investigate', 'plan', 'execute', 'finalize'] as const;
const workflow = defineWorkflow({
  id: 'dawnops-m1', name: 'DawnOps deterministic stubs',
  steps: [inputStep(), ...names.map(name => toolStep(name, name, { arguments: {} })), outputStep('output')],
}).workflow;

function usable(hint: AgentWorkflowCheckpoint, state: RunState) {
  if (halted(state) || hint.graphFingerprint !== workflowGraphFingerprint(workflow)) return false;
  const index = hint.superstep;
  const next = names[index];
  if (!next || hint.phase !== 'after_superstep' || hint.nextNodeIds.length !== 1 || hint.nextNodeIds[0] !== next) return false;
  const required = !state.investigationCompleted ? 'investigate' : !state.planDigest ? 'plan' : 'execute';
  return index <= names.indexOf(required);
}

async function run(deps: WorkflowDeps, runId: string, start?: RunInput): Promise<RunOutcome> {
  const history = start ? null : await deps.ledger.read(runId);
  const hint = history ? await deps.checkpoints.load(runId) : null;
  const checkpoint = history && hint && usable(hint, history.state) ? hint : null;
  const steps = makeSteps(deps, runId, start);
  const tools = new ToolRegistry();
  // Omega can convert tool exceptions to failed steps. Preserve the original error for callers.
  let failure: { error: unknown } | undefined;
  for (const name of names) {
    tools.register(tool({ name, description: `Stub ${name}`, inputSchema: {}, execute: async () => {
      try { await steps[name](); } catch (error) {
        failure = { error };
        throw new Error('WORKFLOW_STEP_FAILED', { cause: error });
      }
      return { done: true };
    } }));
  }
  const runtime = new OmegaRuntime({ tools, providers: new ProviderRegistry() });
  const runner = new AgentWorkflowRunner({ runtime, onEvent: async event => {
    if (event.kind === 'workflow.checkpointed') await deps.checkpoints.save(runId, event.checkpoint);
  } });
  const input = { runId };
  let result;
  try {
    result = checkpoint ? await runner.resume(workflow, { input }, { checkpoint }) : await runner.run(workflow, { input });
  } catch (error) {
    throw failure ? failure.error : error;
  }
  if (failure) throw failure.error;
  if (result.status !== 'succeeded') throw new Error('WORKFLOW_FAILED');
  const { state } = await deps.ledger.read(runId);
  await deps.checkpoints.remove(runId);
  return { state, halted: halted(state, deps.stopAt), omega: { status: result.status, resumedFromCheckpoint: !!checkpoint } };
}

export const startRun = (deps: WorkflowDeps, input: RunInput) => run(deps, input.runId, input);
export const resumeRun = (deps: WorkflowDeps, runId: string) => run(deps, runId);
