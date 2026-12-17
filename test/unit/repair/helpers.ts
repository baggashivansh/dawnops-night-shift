import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { TestContext } from 'node:test';
import { check, config, hash } from '../investigator/helpers.ts';
import { inspectFixture } from '../../../src/investigator/fixture.ts';
import { createCandidateWorkspace } from '../../../src/repair/workspace.ts';
export const source = 'src/checkout.ts';
export async function harness(t: TestContext, action = '') {
  const c = await config(t);
  const workRoot = dirname(c.fixturesRoot);
  const checkPath = join(workRoot, 'check.ts');
  await cp(check, checkPath);
  const hostTirionDir = join(workRoot, 'host');
  await mkdir(join(hostTirionDir, 'auth/accounts/openai_codex'), { recursive: true });
  await writeFile(join(hostTirionDir, 'config'), 'private');
  const omegaPath = join(workRoot, 'fake');
  const load = async (name: string) => (await readFile(join(c.fixturesRoot, name, source), 'utf8')).split('\n');
  const broken = await load('broken'), clean = await load('clean');
  const n = clean.findIndex((s,i) => broken[i] !== s);
  await writeFile(omegaPath, `#!/usr/bin/env node
const fs=require('node:fs'), assert=require('node:assert/strict'), path=require('node:path');
const args=process.argv.slice(2), dir=args[args.indexOf('--cd')+2], base=path.dirname(dir), home=base+'/home';
const file=dir+'/${source}', fix=()=>fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace(${JSON.stringify(broken[n])},${JSON.stringify(clean[n])}));
const check=${JSON.stringify(checkPath)};
${action}
const stdout=JSON.stringify({schema_version:1,session_id:'sess_abc',outcome:{status:'completed'},exit_code:0,
 exit_classification:'success',tools:{calls:3,successes:2,errors:1,denials:0},permissions:{mode:'fail-on-ask',auto_approved:0,denied:0},
 provider:'openai_codex',final_text:'private output'});
console.log(JSON.stringify({status:'succeeded',code:null,message:null,result:{status:'succeeded',exitCode:0,durationMs:10,timedOut:false,cancelled:false,stdout}}));`, { mode: 0o700 });
  const fixture = await inspectFixture(c.fixturesRoot, c.fixtureName);
  const protectedAssets = [{kind:'file',path:checkPath,sha256:hash(await readFile(checkPath))},
    {kind:'tree',root:c.fixturesRoot,path:c.fixtureName,sha256:fixture.treeSha256}] as const;
  const worker = { hostTirionDir, omegaPath, pathEnv: dirname(process.execPath), deadlineMs: 30000, now:c.now };
  return {workRoot, investigator:{...c,checkPath}, worker, protectedAssets, now:c.now,evidenceRoot:c.evidenceRoot};
}
export async function workspace(t: TestContext, action = '', attempt = 'attempt') {
  const c = await harness(t,action);
  const options = {...c.investigator,attemptDir:join(c.workRoot,attempt)};
  return {...c,options,ws:await createCandidateWorkspace(options)};
}
