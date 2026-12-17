import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startRun, resumeRun, type WorkflowDeps } from '../../../src/workflow/workflow.ts';
import { setup, bytes, id, input } from './helpers.ts';

await test('PLANNED stop is inert until removed', async t => {
  const base = await setup(t);
  const calls: string[] = [];
  const deps: WorkflowDeps = { ...base, stopAt: 'PLANNED', stages: { ...base.stages,
    implement(ctx) { calls.push('implement'); return base.stages.implement(ctx); },
    verify(ctx) { calls.push('verify'); return base.stages.verify(ctx); },
  } };
  const result = await startRun(deps, input);
  assert.equal(result.state.status, 'PLANNED');
  assert.equal(result.halted, true);
  assert.deepEqual((await deps.ledger.read(id)).events.map(e => e.type),
    ['RUN_CREATED', 'INVESTIGATION_STARTED', 'INVESTIGATION_COMPLETED', 'PLAN_CREATED']);
  const before = await bytes(base.root);
  assert.equal((await resumeRun(deps, id)).halted, true);
  assert.deepEqual(await bytes(base.root), before);
  assert.deepEqual(calls, []);
  assert.equal((await resumeRun({ ...base, stages: deps.stages }, id)).state.status, 'AWAITING_REVIEW');
  assert.deepEqual(calls, ['implement', 'verify']);
});
