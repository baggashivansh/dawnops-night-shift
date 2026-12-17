import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { validateEvent } from '../../../src/run/events.ts';
import { createStubStages } from '../../../src/workflow/stages.ts';
import { now } from '../ledger/helpers.ts';
import { candidate, id } from './helpers.ts';

const ctx = { runId: id, attempt: 1, blockCycles: 0 };
async function sample(attempt: number) {
  const stages = createStubStages('happy');
  const context = { ...ctx, attempt };
  const investigation = await stages.investigate(context);
  const plan = await stages.plan(context);
  const implementation = await stages.implement(context);
  const verification = await stages.verify({ ...context, candidateSha: candidate(attempt) });
  assert.equal(investigation.outcome, 'issue');
  assert.equal(plan.outcome, 'ok');
  assert.equal(implementation.outcome, 'ok');
  assert.equal(implementation.candidateSha, candidate(attempt));
  assert.equal(verification.outcome, 'ok');
  const binding = { attempt, candidateSha: implementation.candidateSha };
  for (const [type, payload] of [['INVESTIGATION_COMPLETED', { evidenceDigest: investigation.evidenceDigest }],
    ['PLAN_CREATED', { planDigest: plan.planDigest }], ['IMPLEMENTATION_COMPLETED', binding],
    ['VERIFICATION_PASSED', { ...binding, evidenceDigest: verification.evidenceDigest }]] as const) {
    validateEvent({ schemaVersion: 1, runId: id, sequence: 1, eventId: 'stub', timestamp: now().toISOString(), type, payload });
  }
  return { investigation, plan, implementation, verification };
}
await test('stub-only evidence is deterministic, labelled, distinct by step and attempt, and secret-free', async () => {
  const first = await sample(1);
  assert.deepEqual(await sample(1), first);
  const second = await sample(2);
  assert.notEqual(first.implementation.candidateSha, second.implementation.candidateSha);
  const digests = [first, second].flatMap(s => [s.investigation.evidenceDigest, s.plan.planDigest, s.verification.evidenceDigest]);
  assert.equal(new Set(digests).size, 6);
  assert.doesNotMatch(JSON.stringify([first, second]), /gh[pousr]_|sk-|AKIA|-----BEGIN|eyJ[\w-]*\./u);
  assert.match(await readFile(new URL('../../../src/workflow/README.md', import.meta.url), 'utf8'), /What is a stub/u);
});
await test('stub exceptional and retry outcomes depend on context, not mutable call counts', async () => {
  const stages = createStubStages('blocked-then-ok');
  for (let n = 0; n < 2; n++) assert.deepEqual(await stages.implement(ctx), { outcome: 'blocked', reasonCode: 'TOOL_UNAVAILABLE' });
  assert.deepEqual(await stages.implement({ ...ctx, blockCycles: 1 }), { outcome: 'ok', candidateSha: candidate(1) });
  const invalid = await createStubStages('invalid-output').implement(ctx);
  assert.equal(invalid.outcome, 'ok');
  assert.doesNotMatch(invalid.candidateSha, /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/u);
  const throwing = createStubStages('stage-throws');
  await assert.rejects(async () => throwing.implement(ctx), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal(error.constructor, Error);
    return true;
  });
});
