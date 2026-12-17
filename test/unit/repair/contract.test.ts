import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { output,fixtures } from '../investigator/helpers.ts';
import { buildRepairContract } from '../../../src/repair/contract.ts';
import { defaultPolicy } from '../../../src/repair/policy.ts';
await test('only validated observations, budgets and rules, not the answer',async()=>{
 const failingCases=output(true).cases.filter(c=>!c.pass);const policy={...defaultPolicy,maxChangedLines:17,maxFileBytes:31001,maxFilesChanged:3};
 const text=buildRepairContract({failingCases,policy});assert.equal(text,buildRepairContract({failingCases,policy}));
 for (const c of failingCases) {
   assert.ok(text.includes(c.id));
   for (const key of ['subtotalCents', 'discountCents', 'taxCents', 'shippingCents', 'totalCents'] as const) {
     assert.ok(text.includes(`${key}=${String(c.expected[key])}`));
     assert.ok(text.includes(`${key}=${String(c.observed[key])}`));
   }
   assert.throws(() => buildRepairContract({policy, failingCases: [{...c, id: 'bad\nid'}]}));
 }
 assert.match(text, /Maximum files: 3; added \+ removed lines: 17; bytes per file: 31001/);
 assert.doesNotMatch(text, /Math\.|const tax|taxCents\s*=\s*[^0-9\s]/);
 for(const w of ['17','31001','3','src/','network','credentials','tests','forbidden','permitted','policy'])assert.ok(text.toLowerCase().includes(w));
 const load=(name:string)=>readFile(join(fixtures,name,'src/checkout.ts'),'utf8');const broken=await load('broken');
 for(const line of (await load('clean')).split('\n'))if(!broken.includes(line))assert.ok(!text.includes(line));
});
