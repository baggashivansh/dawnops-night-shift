import assert from 'node:assert/strict';
import { readdir, stat, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import { AgentWorkflowRunner, ProviderRegistry } from '@future-agi/omega-core';
import type { Stages } from '../../../src/workflow/stages.ts';
import { resumeRun, startRun } from '../../../src/workflow/workflow.ts';
import { bytes, hint, hints, id, input, setup } from './helpers.ts';

await test('stub stages execute inside one tool-only Omega run with awaited private hints', async t => {
  const deps = await setup(t);
  const run = t.mock.method(AgentWorkflowRunner.prototype, 'run');
  const provider = t.mock.method(ProviderRegistry.prototype, 'get', () => { throw new Error('unexpected provider'); });
  const network = t.mock.method(globalThis, 'fetch', () => { throw new Error('unexpected network'); });
  const calls: string[] = [];
  const record = async (stage: string, node: string) => {
    assert.equal(run.mock.callCount(), 1);
    const checkpoint = await deps.checkpoints.load(id);
    assert.ok(checkpoint && typeof checkpoint === 'object' && 'nextNodeIds' in checkpoint);
    assert.deepEqual(checkpoint.nextNodeIds, [node]);
    assert.equal((await stat(await hint(deps.root))).mode & 0o777, 0o600);
    calls.push(stage);
  };
  const stages: Stages = {
    investigate: async ctx => { await record('investigate', 'investigate'); return deps.stages.investigate(ctx); },
    plan: async ctx => { await record('plan', 'plan'); return deps.stages.plan(ctx); },
    implement: async ctx => { await record('implement', 'execute'); return deps.stages.implement(ctx); },
    verify: async ctx => { await record('verify', 'execute'); return deps.stages.verify(ctx); },
  };
  const result = await startRun({ ...deps, stages }, input);
  assert.deepEqual(calls, ['investigate', 'plan', 'implement', 'verify']);
  assert.deepEqual(result.omega, { status: 'succeeded', resumedFromCheckpoint: false });
  assert.equal(run.mock.callCount(), 1);
  const call = run.mock.calls[0];
  assert.ok(call && call.this instanceof AgentWorkflowRunner);
  assert.deepEqual(call.this.runtime.providers.list(), []);
  assert.equal(provider.mock.callCount(), 0);
  assert.equal(network.mock.callCount(), 0);
  assert.deepEqual(call.arguments[1].input, { runId: id });
  const sdk = await call.result;
  assert.ok(sdk);
  assert.equal(sdk.status, result.omega.status);
  assert.deepEqual(sdk.steps.map(s => s.kind === 'tool' ? s.nodeId : s.kind),
    ['input', 'create', 'investigate', 'plan', 'execute', 'finalize', 'output']);
  assert.equal(await deps.checkpoints.load(id), null);
  assert.deepEqual(await readdir(hints(deps.root)), []);
});

for (const damage of ['garbage', 'truncated', 'huge', 'foreign', 'wrong shape'] as const) {
  await test(`stub ignores ${damage} hint on active history`, async t => {
    const golden = await setup(t);
    const save = t.mock.method(golden.checkpoints, 'save');
    await startRun(golden, input);
    const checkpoint = save.mock.calls.map(c => c.arguments[1]).find(c => c && typeof c === 'object'
      && 'nextNodeIds' in c && Array.isArray(c.nextNodeIds) && c.nextNodeIds.includes('execute'));
    assert.ok(checkpoint && typeof checkpoint === 'object' && 'state' in checkpoint);
    assert.ok(checkpoint.state && typeof checkpoint.state === 'object');
    const deps = await setup(t);
    await deps.ledger.appendMachine(id, { eventId: `${id}:created`, type: 'RUN_CREATED',
      payload: { signal: input.signal, maxAttempts: input.maxAttempts } });
    await deps.checkpoints.save(id, checkpoint);
    const foreign = { ...checkpoint, state: { ...checkpoint.state, input: { runId: 'other-run' } } };
    const contents = { garbage: '!', truncated: JSON.stringify(checkpoint).slice(0, -5), huge: ' '.repeat(2 ** 20) + JSON.stringify(checkpoint),
      foreign: JSON.stringify(foreign), 'wrong shape': JSON.stringify({ state: { input: { runId: id } } }) };
    await writeFile(await hint(deps.root), contents[damage]);
    if (damage !== 'foreign') assert.equal(await deps.checkpoints.load(id), null);
    const resume = t.mock.method(AgentWorkflowRunner.prototype, 'resume');
    const result = await resumeRun(deps, id);
    assert.equal(resume.mock.callCount(), 0);
    assert.equal(result.omega.resumedFromCheckpoint, false);
    assert.equal(result.state.status, 'AWAITING_REVIEW');
    assert.deepEqual(await bytes(deps.root), await bytes(golden.root));
  });
}
await test('stub hook sequence follows durable steps, with no synthetic plan start', async t => {
  const deps = await setup(t);
  const seen: string[] = [];
  await startRun({ ...deps, hooks: { at(boundary, step) { seen.push(`${boundary}/${step}`); } } }, input);
  const expected = ['before-step/create', 'after-step-completed/create'];
  for (const step of ['investigate', 'plan', 'implement:1', 'verify:1']) {
    expected.push(`before-step/${step}`);
    if (step !== 'plan') expected.push(`after-step-started/${step}`);
    expected.push(`after-effect/${step}`, `after-step-completed/${step}`);
  }
  expected.push('awaiting-review/finalize');
  assert.deepEqual(seen, expected);
});
