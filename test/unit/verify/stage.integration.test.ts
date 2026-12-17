import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bytes,id } from '../workflow/helpers.ts';
import { resumeRun } from '../../../src/workflow/workflow.ts';
import { scenario } from './helpers.ts';
await test('real workflow stops at review, idempotently',async t=>{
  const r = await scenario(t,'pass');
  const {events} = await r.deps.ledger.read(id);
  assert.deepEqual(events.map(e=>e.type),['RUN_CREATED','INVESTIGATION_STARTED','INVESTIGATION_COMPLETED','PLAN_CREATED',
    'IMPLEMENTATION_STARTED','IMPLEMENTATION_COMPLETED','VERIFICATION_STARTED','VERIFICATION_PASSED']);
  assert.equal(r.state.status,'AWAITING_REVIEW');
  assert.equal(r.state.verified?.evidenceDigest,(await r.read()).factsSha256);
  const before = await bytes(r.deps.root);
  assert.doesNotMatch(String(before[0]),/checkout|discount|:9720|:9800|@@|\/|private/);
  await resumeRun(r.deps,id);
  assert.deepEqual(await bytes(r.deps.root),before);
});
await test('smoke failure never verifies, bad pin blocks',async t=>{
  const r = await scenario(t,'smoke');
  const {events} = await r.deps.ledger.read(id);
  assert.ok(events.some(e=>e.type==='IMPLEMENTATION_FAILED'&&e.payload.reasonCode==='SMOKE_CHECK_FAILED'));
  assert.ok(!events.some(e=>e.type==='VERIFICATION_STARTED'));
  assert.equal((await scenario(t,'block')).state.blocked?.reasonCode,'CHECK_REPLACED');
});
