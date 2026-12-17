import assert from 'node:assert/strict';
import { test } from 'node:test';
import { candidateIdentity,computePatchSha256 } from '../../../src/repair/identity.ts';
import { hash } from '../investigator/helpers.ts';
await test('canonical identity binds each input',()=>{
 const change={path:'b',op:'modified' as const,beforeSha256:hash('a'),afterSha256:hash('b'),addedLines:1,removedLines:1};
 const changes=[change,{...change,path:'a'}];const patchSha256=computePatchSha256(changes);assert.equal(computePatchSha256(changes.reverse()),patchSha256);
 const data={preTreeSha256:hash('pre'),postTreeSha256:hash('post'),patchSha256,changedPaths:['b','a']};
 const identity=candidateIdentity(data);assert.deepEqual(identity,candidateIdentity({...data,changedPaths:['a','b']}));assert.match(identity.candidateSha,/^[a-f0-9]{64}$/);
 const fields = { schemaVersion: 1, preTreeSha256: data.preTreeSha256, postTreeSha256: data.postTreeSha256,
   patchSha256, changedPaths: ['a', 'b'] };
 assert.deepEqual(identity, { ...fields, candidateSha: hash(JSON.stringify(fields)) });
 assert.equal(patchSha256, hash(JSON.stringify(changes)));
 assert.deepEqual(candidateIdentity(data), identity);
 for(const edit of [{preTreeSha256:hash('x')},{postTreeSha256:hash('x')},{patchSha256:hash('x')},{changedPaths:['a']}])assert.notEqual(candidateIdentity({...data,...edit}).candidateSha,identity.candidateSha);
});
