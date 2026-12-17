import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stat,readdir,symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { workspace,source } from './helpers.ts';
import { createCandidateWorkspace } from '../../../src/repair/workspace.ts';
await test('private exact copy, no reuse or traversal',async t=>{
 const {ws,options,protectedAssets,workRoot}=await workspace(t);
 assert.equal(ws.preTreeSha256,protectedAssets[1].sha256);assert.deepEqual(await readdir(ws.home),[]);
 for(const dir of [ws.dir,ws.home,ws.attemptDir,join(ws.dir,'src')])assert.equal((await stat(dir)).mode&0o777,0o700);
 assert.equal((await stat(join(ws.dir,source))).mode&0o777,0o600);
 const link=join(workRoot,'link');await symlink(ws.dir,link);
 for(const attemptDir of [link,ws.attemptDir,join(workRoot, '.hidden'),join(workRoot,'missing','child'),join(link,'child'),'relative',workRoot+'/../escape'])await assert.rejects(createCandidateWorkspace({...options,attemptDir}));
});
