import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluatePatch } from '../../../src/repair/policy.ts';
import { hash } from '../investigator/helpers.ts';

function tree(text:string) {
  const content = Buffer.from(text);
  const file = {path:'src/x.ts', kind:'file' as const, mode:0o600, content, size:content.length, sha256:hash(text)};
  return {entries:[file], truncated:false};
}
const header = '--- a/src/x.ts\n+++ b/src/x.ts\n';
const end = '\n\\ No newline at end of file\n';
for (const [name,before,after,range,body,removed,added] of [
  ['empty','','a\n','-0,0 +1,1','+a\n',0,1],
  ['unterminated','x','y','-1,1 +1,1',`-x${end}+y${end}`,1,1],
  ['newlines','\n','\n\n\n','-1,0 +2,2','+\n+\n',0,2],
  ['CRLF','x\r\n','y\r\n','-1,1 +1,1','-x\r\n+y\r\n',1,1],
  ['middle','a\nb\nc\nd','a\ne\nd','-2,2 +2,1','-b\n-c\n+e\n',2,1],
  ['add LF','x','x\n','-1,1 +1,1',`-x${end}+x\n`,1,1],
  ['remove LF','x\n','x','-1,1 +1,1',`-x\n+x${end}`,1,1]
] as const) {
  await test(name,()=>{
    const result = evaluatePatch(tree(before),tree(after));
    assert.equal(result.diff,`${header}@@ ${range} @@\n${body}`);
    assert.deepEqual(result.changes.map(c=>[c.removedLines,c.addedLines]),[[removed,added]]);
  });
}
await test('30 KiB without LF',()=>{
  const start = performance.now();
  const result = evaluatePatch(tree(''),tree('x'.repeat(30*1024)));
  assert.ok(performance.now()-start < 1000);
  assert.ok(result.diff.startsWith(header+'@@ -0,0 +1,1 @@\n+x'));
  assert.deepEqual(result.changes.map(c=>[c.removedLines,c.addedLines]),[[0,1]]);
});
