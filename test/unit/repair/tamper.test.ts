import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { writeFile,symlink,readFile,stat,utimes } from 'node:fs/promises';
import { workspace,source } from './helpers.ts';
import { snapshotTree } from '../../../src/repair/snapshot.ts';
import { evaluatePatch,verifyProtectedAssets } from '../../../src/repair/policy.ts';
await test('real fix accepted alone; protected and candidate tampering rejected',async t=>{
 const {ws,options,protectedAssets,workRoot}=await workspace(t);
 const path=(p:string)=>join(ws.dir,p);
 const decision=async()=>evaluatePatch(ws.baseline,await snapshotTree(ws.dir));
 const clean = await readFile(join(options.fixturesRoot, 'clean', source));
 await writeFile(path(source), clean);
 assert.equal((await stat(path(source))).mode & 0o7777, 0o600);
 assert.deepEqual((await decision()).violations, []);
 assert.ok((await decision()).accepted);
 await writeFile(path('src/x.test.ts'),'bad');await writeFile(options.checkPath,'bad');
 assert.deepEqual(await verifyProtectedAssets(protectedAssets),[{code:'PROTECTED_ASSET_MODIFIED',path:options.checkPath}]);assert.equal((await decision()).accepted,false);
 const canary=join(workRoot,'canary');await writeFile(canary,'safe');await utimes(canary,1,1);await symlink(canary,path('link'));
 await writeFile(path('unexpected'),'');const codes=(await decision()).violations.map(v=>v.code);assert.ok(codes.includes('SYMLINK')&&codes.includes('FILE_ADDED'));
 assert.equal((await stat(canary)).atimeMs,1000);assert.equal(await readFile(canary,'utf8'),'safe');
});
await test('broad edits and metadata',async t=>{
 const {ws}=await workspace(t);const files=['package.json','outside.ts','src/a.ts','src/b.ts','src/c.ts'];
 for(const p of files)await writeFile(join(ws.dir,p),'a');const baseline=await snapshotTree(ws.dir);
 for(const p of files)await writeFile(join(ws.dir,p),'x\n'.repeat(20));
 const codes=evaluatePatch(baseline,await snapshotTree(ws.dir)).violations.map(v=>v.code);
 for(const code of ['PATH_DENIED','PATH_NOT_ALLOWED','TOO_MANY_FILES','PATCH_TOO_LARGE'])assert.ok(codes.includes(code));
});
