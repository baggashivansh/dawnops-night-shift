import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hash } from '../investigator/helpers.ts';
import { evaluatePatch } from '../../../src/repair/policy.ts';
import type { TreeEntry } from '../../../src/repair/snapshot.ts';
const file=(path='src/checkout.ts',text='a')=>({path,content:Buffer.from(text),sha256:hash(text),mode:0o600,size:Buffer.byteLength(text),kind:'file' as const});
const tree=(...entries:TreeEntry[])=>({entries,truncated:false});
await test('policy accumulates structural, text, mode and budget failures',()=>{
 const before=tree(file());const changed=file(undefined,'b');assert.ok(evaluatePatch(before,tree(changed)).accepted);
 const cases: [string,Partial<TreeEntry>][]=[['SPECIAL_FILE',{kind:'other'}],['SYMLINK',{kind:'symlink'}],['EXECUTABLE_BIT',{mode:0o700}],['MODE_CHANGED',{mode:0o644}],['FILE_TOO_LARGE',{size:32769}],['BINARY_CONTENT',{content:Buffer.from([255])}],['BINARY_CONTENT',{content:Buffer.from([0])}],['PATCH_TOO_LARGE',file(undefined,'b\n'.repeat(13))]];
 for(const [code,edit] of cases)assert.ok(evaluatePatch(before,tree({...changed,...edit})).violations.some(v=>v.code===code),code);
 const paths=['src/a.ts','src/b.ts','src/c.ts','outside.ts','src/a.js'];
 const result=evaluatePatch(tree(file(),...paths.map(p=>file(p))),{truncated:true,entries:[...paths.map(p=>file(p,'b')),file('new'),{...file('dir'),kind:'dir'}]});
 for(const code of ['DIRECTORY_ADDED','FILE_ADDED','FILE_DELETED','PATH_NOT_ALLOWED','TYPE_NOT_ALLOWED','TOO_MANY_FILES','SNAPSHOT_LIMIT'])assert.ok(result.violations.some(v=>v.code===code),code);
 assert.equal(evaluatePatch(before,before).violations[0]?.code,'EMPTY_PATCH');
});
await test('line trimming, bounded UTF-8 diff and sorted unique violations', () => {
  const before = tree(file(undefined, 'start\nold\nend\n'));
  const after = tree(file(undefined, 'start\n' + '€'.repeat(9000) + '\nend\n'));
  const result = evaluatePatch(before, after);
  assert.equal(result.accepted, true);
  assert.equal(result.changes[0]?.addedLines, 1);
  assert.equal(result.changes[0].removedLines, 1);
  assert.match(result.diff, /@@ -2,1 \+2,1 @@\n-old\n\+€/);
  assert.ok(Buffer.byteLength(result.diff) <= 16384);
  assert.ok(!result.diff.includes('�'));
  const entries = Array.from({length: 60}, (_, i) => file(`src/${String(i)}.ts`));
  const { violations } = evaluatePatch(tree(), tree(...entries));
  assert.equal(violations.length, 50);
  assert.deepEqual(violations.map(v => v.path), entries.map(e => e.path).sort().slice(0, 50));
});
await test('deny matrix even within src',()=>{
 for(const segment of ['.gitignore','.env','.ssh','.npmrc','.tirion','.omega','.cursor','NODE_MODULES','package.json','package-lock.json','Test','tests','__tests__','checks','evidence','hooks','credentials','fixtures','x.test.ts','x.spec.ts','x.check.ts']){
 const path='src/'+segment;assert.ok(evaluatePatch(tree(),tree(file(path))).violations.some(v=>v.code==='PATH_DENIED'),path);
 }
});
