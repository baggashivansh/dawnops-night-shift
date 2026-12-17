import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startRun, resumeRun } from '../../../src/workflow/workflow.ts';
import { setup, bytes, id, input } from './helpers.ts';
await test('VERIFYING stops before effect until removed', async t => {
 const base=await setup(t); let calls=0;
 const stages={...base.stages,verify: ((ctx)=>{calls++; return base.stages.verify(ctx);}) as typeof base.stages.verify};
 const deps={...base, stages,stopAt:'VERIFYING' as const};
 const result=await startRun(deps,input);
 assert.equal(result.state.status,'VERIFYING');assert.equal(result.halted,true);
 assert.deepEqual((await deps.ledger.read(id)).events.slice(4).map(e=>e.type),['IMPLEMENTATION_STARTED','IMPLEMENTATION_COMPLETED','VERIFICATION_STARTED']);
 const before=await bytes(base.root);
 assert.equal((await resumeRun(deps,id)).halted,true);assert.deepEqual(await bytes(base.root),before);assert.equal(calls,0);
 assert.equal((await resumeRun({...base,stages},id)).state.status,'AWAITING_REVIEW');assert.equal(calls,1);
});
