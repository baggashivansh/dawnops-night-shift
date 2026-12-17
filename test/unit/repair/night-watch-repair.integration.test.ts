import assert from 'node:assert/strict';
import { test,type TestContext } from 'node:test';
import { readFile,appendFile,stat } from 'node:fs/promises';
import { join } from 'node:path';
import { output } from '../investigator/helpers.ts';
import { startRun } from '../../../src/workflow/workflow.ts';
import { setup,input,id,bytes,lines } from '../workflow/helpers.ts';
import { harness,source } from './helpers.ts';
import { createRepairStages } from '../../../src/repair/stage.ts';
import { assertCandidateUnchanged,candidateIdentity } from '../../../src/repair/identity.ts';
import { inspectFixture } from '../../../src/investigator/fixture.ts';
async function run(t:TestContext,action:string,deadlineMs=30000){
 const base=await setup(t);const c=await harness(t,action);c.worker.deadlineMs=deadlineMs;
 const result=await startRun({...base,stages:createRepairStages(c),stopAt:'VERIFYING'},input);
 return {...result,events:(await base.ledger.read(id)).events,attempt:join(c.workRoot,id,'attempt-1'),root:base.root};
}
await test('real M2 to VERIFYING only; receipts private, mutation invalidates identity',async t=>{
 const r=await run(t,'fix();');assert.deepEqual(r.events.map(e=>e.type),['RUN_CREATED','INVESTIGATION_STARTED','INVESTIGATION_COMPLETED','PLAN_CREATED','IMPLEMENTATION_STARTED','IMPLEMENTATION_COMPLETED','VERIFICATION_STARTED']);assert.equal(r.state.status,'VERIFYING');
 const path=join(r.attempt,'candidate.json');const receipt=JSON.parse(await readFile(path,'utf8')) as {identity:ReturnType<typeof candidateIdentity>;nonAuthoritativeSmoke:boolean};assert.equal(receipt.nonAuthoritativeSmoke,true);assert.equal((await stat(path)).mode&0o777,0o600);assert.equal(r.state.candidate?.sha,receipt.identity.candidateSha);
 const [ledger,effects]=await bytes(r.root);assert.ok(ledger&&effects);assert.doesNotMatch(ledger.toString(),/checkout|discount|:9720|:9800|---|\/|VERIFICATION_PASSED/);assert.deepEqual(lines(effects.toString()).map(x=>x.key),['investigate','plan','implement:1']);
 assert.equal(r.halted, true);
 for (const item of output(true).cases) {
   assert.equal(ledger.includes(item.id), false);
   for (const amounts of [item.expected, item.observed]) {
     for (const value of Object.values({ ...amounts })) {
       assert.equal(ledger.includes(`:${String(value)},`), false);
       assert.equal(ledger.includes(`:${String(value)}}`), false);
     }
   }
 }
 assert.doesNotMatch(ledger.toString(), /@@|\+\+\+|sessionId|toolCalls|private|observed|expected/);
 await appendFile(join(r.attempt,'candidate',source),' ');await assert.rejects(assertCandidateUnchanged(r.attempt,'candidate',receipt.identity),{code:'CANDIDATE_MUTATED'});
 assert.notEqual(candidateIdentity({...receipt.identity,postTreeSha256:(await inspectFixture(r.attempt,'candidate')).treeSha256}).candidateSha,receipt.identity.candidateSha);
});
await test('tampered check rejects fix; restore pinned bytes for retry',async t=>{
 const r=await run(t,`fix();const backup=check+'.bak';if(base.endsWith('attempt-1')){fs.copyFileSync(check,backup);fs.appendFileSync(check,' ')}else fs.copyFileSync(backup,check);`);
 assert.deepEqual(r.events.slice(4).map(e => e.type), ['IMPLEMENTATION_STARTED', 'IMPLEMENTATION_FAILED',
   'IMPLEMENTATION_STARTED', 'IMPLEMENTATION_COMPLETED', 'VERIFICATION_STARTED']);
 assert.deepEqual(r.events[5]?.payload, { attempt: 1, reasonCode: 'PATCH_POLICY_VIOLATION' });
 assert.equal(r.state.candidate?.attempt,2);assert.equal(r.state.status,'VERIFYING');assert.ok(r.events.some(e=>e.type==='IMPLEMENTATION_FAILED'&&e.payload.reasonCode==='PATCH_POLICY_VIOLATION'));
});
await test('comment fails smoke',async t=>{const r=await run(t,"fs.appendFileSync(file,'\\n// comment')");assert.ok(r.events.some(e=>e.type==='IMPLEMENTATION_FAILED'&&e.payload.reasonCode==='SMOKE_CHECK_FAILED'));});
await test('timeout blocks, no retry',async t=>{const r=await run(t,"fs.writeFileSync(base+'/pid',String(process.pid));setInterval(()=>{},500)",1000);assert.equal(r.state.status,'BLOCKED');assert.ok(r.events.some(e=>e.type==='RUN_BLOCKED'&&e.payload.reasonCode==='WORKER_TIMEOUT'));const pid=Number(await readFile(join(r.attempt,'pid'),'utf8'));assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});});
