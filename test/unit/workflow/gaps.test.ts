import assert from 'node:assert/strict';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { test } from 'node:test';
import type { FaultHooks } from '../../../src/workflow/hooks.ts';
import { resumeBlocked } from '../../../src/workflow/review.ts';
import { resumeRun, startRun } from '../../../src/workflow/workflow.ts';
import { actor, bytes, effectsPath, eventsPath, id, input, lines, rejectsWith, setup, started } from './helpers.ts';

await test('G1: each changed start field conflicts without appending', async t => {
  const deps = await started(t);
  const before = await readFile(eventsPath(deps.root));
  for (const change of [{ maxAttempts: 1 }, { signal: { ...input.signal, ref: 'other' } },
    { signal: { ...input.signal, kind: 'other' } }]) {
    await rejectsWith(() => startRun(deps, { ...input, ...change }), 'IDEMPOTENCY_CONFLICT');
    assert.deepEqual(await readFile(eventsPath(deps.root)), before);
  }
});

for (const [stage, outcome] of [['investigate', 'blocked'], ['investigate', 'escalate'],
  ['plan', 'failed'], ['implement', 'blocked']] as const) {
  await test(`G2: invalid ${stage} ${outcome} reason fails without leaking`, async t => {
    const deps = await setup(t);
    const reasonCode = ['gh', 'p_', 'X'.repeat(36)].join('');
    if (stage === 'investigate') deps.stages.investigate = () => Promise.resolve({ outcome, reasonCode });
    else deps.stages[stage] = () => Promise.resolve({ outcome, reasonCode });
    const { state } = await startRun(deps, input);
    assert.equal(state.status, 'FAILED');
    assert.equal(state.terminalReasonCode, 'STAGE_OUTPUT_INVALID');
    const { events } = await deps.ledger.read(id);
    assert.equal(events.filter(e => e.type === 'RUN_FAILED').length, 1);
    for (const data of await bytes(deps.root)) {
      assert.ok(data);
      assert.equal(data.includes(reasonCode), false);
    }
  });
}

await test('G3: ledger preserves each distinct stage result', async t => {
  const deps = await setup(t);
  const investigation = 'a1'.repeat(32);
  const planDigest = 'b2'.repeat(32);
  const candidateSha = 'c3'.repeat(20);
  const verification = 'd4'.repeat(32);
  await startRun({ ...deps, stages: {
    investigate: () => Promise.resolve({ outcome: 'issue', evidenceDigest: investigation }),
    plan: () => Promise.resolve({ outcome: 'ok', planDigest }),
    implement: () => Promise.resolve({ outcome: 'ok', candidateSha }),
    verify: () => Promise.resolve({ outcome: 'ok', evidenceDigest: verification }),
  } }, input);
  const { events } = await deps.ledger.read(id);
  assert.deepEqual(events.find(e => e.type === 'INVESTIGATION_COMPLETED')?.payload, { evidenceDigest: investigation });
  assert.deepEqual(events.find(e => e.type === 'PLAN_CREATED')?.payload, { planDigest });
  assert.deepEqual(events.find(e => e.type === 'IMPLEMENTATION_COMPLETED')?.payload, { attempt: 1, candidateSha });
  assert.deepEqual(events.find(e => e.type === 'VERIFICATION_PASSED')?.payload,
    { attempt: 1, candidateSha, evidenceDigest: verification });
});

await test('G4: two human resumes produce three distinct blocks on the same attempt', async t => {
  const deps = await started(t, 'stage-throws');
  assert.equal(deps.result.state.status, 'BLOCKED');
  for (let cycle = 0; cycle < 2; cycle++) {
    await resumeBlocked(deps.ledger, id, { actor });
    assert.notEqual((await deps.ledger.read(id)).state.status, 'BLOCKED');
    assert.equal((await resumeRun(deps, id)).state.status, 'BLOCKED');
  }
  const { events } = await deps.ledger.read(id);
  assert.deepEqual(events.map(e => [e.eventId, e.type]), [
    [`${id}:created`, 'RUN_CREATED'], [`${id}:investigate:started`, 'INVESTIGATION_STARTED'],
    [`${id}:investigate:completed`, 'INVESTIGATION_COMPLETED'], [`${id}:plan:created`, 'PLAN_CREATED'],
    [`${id}:implement:1:started`, 'IMPLEMENTATION_STARTED'],
    [`${id}:terminal:RUN_BLOCKED:1`, 'RUN_BLOCKED'], [`${id}:human:resumed:1`, 'RUN_RESUMED'],
    [`${id}:terminal:RUN_BLOCKED:2`, 'RUN_BLOCKED'], [`${id}:human:resumed:2`, 'RUN_RESUMED'],
    [`${id}:terminal:RUN_BLOCKED:3`, 'RUN_BLOCKED'],
  ]);
});

for (const interrupted of [false, true]) {
  await test(`G5: ledger alone prevents replay at ${interrupted ? 'plan' : 'review'}`, async t => {
    const deps = await setup(t);
    if (interrupted) {
      const stop = new Error('interrupt');
      await assert.rejects(startRun({ ...deps, hooks: { at(boundary, step) {
        if (boundary === 'before-step' && step === 'implement:1') throw stop;
      } } }, input), error => error === stop);
      assert.equal((await deps.ledger.read(id)).events.at(-1)?.type, 'PLAN_CREATED');
      await deps.checkpoints.remove(id);
    } else assert.equal((await startRun(deps, input)).state.status, 'AWAITING_REVIEW');
    await rm(effectsPath(deps.root));
    const before = await bytes(deps.root);
    const calls = [t.mock.method(deps.stages, 'investigate'), t.mock.method(deps.stages, 'plan'),
      t.mock.method(deps.stages, 'implement'), t.mock.method(deps.stages, 'verify')];
    assert.equal((await resumeRun(deps, id)).state.status, 'AWAITING_REVIEW');
    assert.deepEqual(calls.map(fn => fn.mock.callCount()), interrupted ? [0, 0, 1, 1] : [0, 0, 0, 0]);
    if (!interrupted) assert.deepEqual(await bytes(deps.root), before);
  });
}

await test('G6: identical valid investigation receipts are corruption', async t => {
  const deps = await started(t);
  const path = effectsPath(deps.root);
  const text = await readFile(path, 'utf8');
  assert.equal(lines(text)[0]?.key, 'investigate');
  await writeFile(path, text.slice(0, text.indexOf('\n') + 1).repeat(2));
  const produce = t.mock.fn(() => Promise.resolve(null));
  await assert.rejects(deps.effects.perform('investigate', produce), { code: 'EFFECT_STORE_CORRUPT' });
  assert.equal(produce.mock.callCount(), 0);
});

await test('G9: only entering review fires the hook', async t => {
  let calls = 0;
  const hooks: FaultHooks = { at(boundary) { if (boundary === 'awaiting-review') calls++; } };
  const deps = { ...await setup(t), hooks };
  assert.equal((await startRun(deps, input)).state.status, 'AWAITING_REVIEW');
  assert.equal(calls, 1);
  await resumeRun(deps, id);
  assert.equal(calls, 1);
});
