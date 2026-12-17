import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { writeFile,symlink,mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { temp } from '../ledger/helpers.ts';
import { hash } from '../investigator/helpers.ts';
import { snapshotTree } from '../../../src/repair/snapshot.ts';
await test('FIFO and external directory link are metadata only', async t => {
  const root = await temp(t);
  const outside = await temp(t);
  await writeFile(join(outside, 'secret'), 'not part of snapshot');
  await symlink(outside, join(root, 'link'));
  execFileSync('/usr/bin/mkfifo', [join(root, 'pipe')]);
  const tree = await snapshotTree(root);
  assert.equal(tree.truncated, false);
  assert.deepEqual(tree.entries.map(e => [e.path, e.kind, e.content, e.sha256]), [
    ['link', 'symlink', undefined, undefined], ['pipe', 'other', undefined, undefined],
  ]);
  assert.deepEqual(await snapshotTree(join(root, 'link')), { entries: [], truncated: true });
});
await test('byte order, dotfiles, links and streaming bounds',async t=>{
 const root=await temp(t); const big=Buffer.alloc(65537);
 await writeFile(join(root,'.a'),big);await symlink(root,join(root,'link'));
 const tree=await snapshotTree(root);assert.equal(tree.truncated,false);
 assert.deepEqual(tree.entries.map(e=>e.kind),['file','symlink']);assert.equal(tree.entries[0]?.sha256,hash(big));assert.equal(tree.entries[0].content,undefined);
 await writeFile(join(root,'huge'),Buffer.alloc(1048577));assert.equal((await snapshotTree(root)).truncated,true);
 const deep=await temp(t);await mkdir(join(deep,'a/b/c/d/e/f/g/h/i'),{recursive:true});assert.equal((await snapshotTree(deep)).truncated,true);
 const many=await temp(t);for(let i=0;i<257;i++)await writeFile(join(many,String(i)),'');
 const capped=await snapshotTree(many);assert.equal(capped.entries.length,256);assert.ok(capped.truncated);
});
