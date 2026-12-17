import assert from 'node:assert/strict';
import { test } from 'node:test';
import { writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { config, check, hash, output } from '../investigator/helpers.ts';
import { runVerificationCheck } from '../../../src/verify/index.ts';

await test('real checks classify pass, failure and changed pin',async t=>{
  const {fixturesRoot} = await config(t);
  for (const name of ['broken','clean','changed']) {
    const result = await runVerificationCheck({checkSourcePath:check,expectedCheckSha256:name==='changed'?'0'.repeat(64):hash(await readFile(check)),
      checkId:'checkout-total-v1',dir:join(fixturesRoot,name),workDir:join(fixturesRoot,'work-'+name),timeoutMs:5000});
    if (name==='changed') assert.deepEqual(result,{kind:'blocked',reasonCode:'CHECK_REPLACED'});
    else assert.equal(result.kind,name==='broken'?'fail':'pass');
  }
});
// A check cannot spawn under --permission. Inject a test runtime that creates a child
// before processing any argv, so the runner's process-group deadline is exercised.
await test('deadline reaps the runtime and its grandchild process group',async t=>{
  const {fixturesRoot} = await config(t);
  const runtime = join(fixturesRoot,'runtime.cjs');
  const pids = join(fixturesRoot,'pids');
  await writeFile(runtime,`#!${process.execPath}
const child = require('node:child_process').spawn(process.execPath,['-e','setTimeout(()=>{},15000)']);
require('node:fs').writeFileSync(${JSON.stringify(pids)},[process.pid,child.pid].join(','));
`,{mode:0o700});
  const result = await runVerificationCheck({nodePath:runtime,checkSourcePath:check,expectedCheckSha256:hash(await readFile(check)),
    checkId:'checkout-total-v1',dir:join(fixturesRoot,'clean'),workDir:fixturesRoot,timeoutMs:1000});
  assert.deepEqual(result,{kind:'blocked',reasonCode:'CHECK_TIMEOUT'});
  const ids = (await readFile(pids,'utf8')).split(',').map(Number);
  assert.equal(ids.length,2);
  for (const pid of ids) {
    assert.ok(pid>0);
    assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
  }
});
const emit = (broken:boolean) => `console.log(${JSON.stringify(JSON.stringify(output(broken)))})`;
for (const [body,expected] of [
  ['setInterval(()=>{},500)','CHECK_TIMEOUT'],['console.log("x".repeat(9000))','CHECK_OUTPUT_TOO_LARGE'],
  ['console.log(1)','CHECK_OUTPUT_MALFORMED'],['process.stdout.write(Buffer.from([255]))','CHECK_OUTPUT_MALFORMED'],
  ['process.exit(70)','CHECK_EXIT_UNEXPECTED'],['process.kill(process.pid,"SIGTERM")','CHECK_SIGNALED'],
  [emit(true),'CHECK_RESULT_MISMATCH'],[emit(false)+';process.exitCode=1','CHECK_RESULT_MISMATCH'],
  [emit(false).replace('checkout-total','other'),'CHECK_OUTPUT_MALFORMED'],
  [`if (process.env.PATH || process.env.HOME || process.env.NODE_OPTIONS) {${emit(true)};process.exitCode=1} else {${emit(false)}}`,'pass'],
] as const) {
  await test('isolated protocol: '+expected,async t=>{
    const {fixturesRoot} = await config(t);
    const path = join(fixturesRoot,'probe.ts');
    await writeFile(path,body);
    const r = await runVerificationCheck({checkSourcePath:path,expectedCheckSha256:hash(body),checkId:'checkout-total-v1',
      dir:join(fixturesRoot,'clean'),workDir:fixturesRoot,timeoutMs:1000});
    assert.equal(r.kind==='blocked'?r.reasonCode:r.kind,expected);
  });
}
