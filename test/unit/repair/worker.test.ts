import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { readFile,stat,rm } from 'node:fs/promises';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { workspace,source } from './helpers.ts';
import { runRepairWorker } from '../../../src/repair/worker.ts';
await test('exact invocation, isolated env and links, private task and cleanup',async t=>{
 const {worker,ws,options}=await workspace(t,`assert.deepEqual(args,['subagent','run','--command','tirion',...['--cd',dir,'--access','workspace','--prompt-permission-mode','fail-on-ask','--shell-sandbox','required','--format','result-json','--prompt','-'].flatMap(x=>['--arg',x]),'--task-file',base+'/task.md','--cwd',dir,'--env','HOME='+home,'--timeout-ms','30000','--store',base+'/subagent-sessions.json','--json']);
 assert.equal(process.cwd(),dir);
 assert.equal(fs.readFileSync(base+'/task.md','utf8'),'secret prompt');
 for(const p of ['config','auth/accounts/openai_codex']) {
   assert.equal(fs.readlinkSync(home+'/.tirion/'+p),path.dirname(base)+'/host/'+p);
 }
 for(const p of [base+'/omega-home', home+'/.tirion', home+'/.tirion/auth', home+'/.tirion/auth/accounts']) {
   assert.equal(fs.statSync(p).mode & 0o7777, 0o700);
 }
 fs.writeFileSync(base+'/keys',Object.keys(process.env).sort().join(','));fix();`);
 const record=await runRepairWorker(worker,ws,'secret prompt');assert.equal(record.exitCode,0);assert.equal(record.outcome,'exited');assert.ok(record.omegaPid);
 assert.deepEqual(record.omega,{status:'succeeded',workerStatus:'succeeded',workerExitCode:0,timedOut:false});
 assert.deepEqual(record.tirion,{outcome:'completed',exitClassification:'success',sessionId:'sess_abc',toolCalls:3});
 assert.doesNotMatch(JSON.stringify(record),/secret prompt|private|\/host/);
 assert.equal((await readFile(join(ws.attemptDir,'keys'),'utf8')).replace(',__CF_USER_TEXT_ENCODING',''),'HOME,PATH');
 assert.deepEqual(await readFile(join(ws.dir,source)),await readFile(join(options.fixturesRoot,'clean',source)));
 assert.equal((await stat(join(ws.attemptDir,'task.md'))).mode&0o777,0o600);await assert.rejects(stat(ws.home));await stat(join(worker.hostTirionDir,'config'));
});
await test('missing host auth never launches',async t=>{
 const {worker,ws}=await workspace(t);await rm(join(worker.hostTirionDir,'auth'),{recursive:true});const r=await runRepairWorker(worker,ws,'task');assert.equal(r.outcome,'spawn-failed');assert.equal(r.omegaPid,null);await assert.rejects(stat(ws.home));
});
await test('garbage exit and detached orphan sweep',async t=>{
 const {worker,ws}=await workspace(t,"console.log('garbage');process.exit(7)",'attempt-1');
 const sibling=spawn(process.execPath,['-e','setInterval(()=>{},1000)',ws.attemptDir+'0'],{detached:true,stdio:'ignore'});
 t.after(()=>{sibling.kill('SIGKILL');});
 await once(sibling,'spawn');
 const child=spawn(process.execPath,['-e','setInterval(()=>{},1000)',ws.attemptDir],{detached:true,stdio:'ignore'});const exit=once(child,'exit');t.after(()=>{child.kill('SIGKILL');});
 const r = await runRepairWorker(worker, ws, 'task');
 assert.equal(r.exitCode, 7);
 assert.equal(r.omega, null);
 if (!r.sweptProcesses) {
   const listing = spawnSync('/bin/ps', ['-ax', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 8388608 });
   const error = listing.error as NodeJS.ErrnoException | undefined;
   t.diagnostic(JSON.stringify({ code: error?.code, status: listing.status,
     visible: listing.status === 0 && listing.stdout.includes(ws.attemptDir) }));
 }
 assert.ok(r.sweptProcesses >= 1);
 assert.equal((await exit)[1], 'SIGKILL');
 assert.equal(sibling.kill(0),true,'attempt-1 sweep must leave attempt-10 alive');
});
await test('watchdog kills group, preserves link targets',async t=>{
 const {worker,ws}=await workspace(t,`require('node:child_process').spawn(process.execPath,['-e',"require('node:fs').writeFileSync('pid',String(process.pid));setInterval(()=>{},500)"]);setInterval(()=>{},500);`);
 const r=await runRepairWorker({...worker,deadlineMs:1},ws,'task');assert.equal(r.outcome,'watchdog-killed');
 assert.equal(Date.parse(r.deadline) - Date.parse(r.startedAt), 1250);
 assert.ok(r.omegaPid);
 assert.throws(() => process.kill(Number(r.omegaPid), 0), { code: 'ESRCH' });
 assert.equal(await readFile(join(worker.hostTirionDir, 'config'), 'utf8'), 'private');
 await wait(100);
 const pid=Number(await readFile(join(ws.dir,'pid'),'utf8'));assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});await assert.rejects(stat(ws.home));await stat(join(worker.hostTirionDir,'auth/accounts/openai_codex'));
});
