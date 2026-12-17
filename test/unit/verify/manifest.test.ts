import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hash, verifyCandidate } from '../../../src/verify/index.ts';
import { loadTrustedManifest, pinsFromManifest } from '../../../src/verify/manifest.ts';
import { temp } from '../workflow/helpers.ts';
import { scenario } from './helpers.ts';

await test('CI must fail on drift: editing a trusted check requires updating its manifest',async()=>{
  const manifest = loadTrustedManifest();
  assert.equal(manifest.checks.length,2);
  for (const check of manifest.checks) assert.equal(hash(await readFile(check.path)),check.sha256,check.id);
});
await test('strict manifest',async t=>{
  const path = join(await temp(t),'manifest.json');
  const m = loadTrustedManifest();
  const [first,second] = m.checks;
  assert.ok(first && second);
  for (const change of [{extra:1},{id:second.id},{sha256:'x'},{path:'/tmp/check.ts'},{path:'src/investigator/checks/../x.ts'}]) {
    await writeFile(path,JSON.stringify({...m,checks:[{...first,...change},second]}));
    assert.throws(()=>loadTrustedManifest(path));
  }
});
for (const replace of ['file','digest']) {
  await test('CHECK_REPLACED: '+replace,async t=>{
    const r = await scenario(t);
    const m = loadTrustedManifest();
    const first = m.checks[0];
    assert.ok(first);
    if (replace === 'digest') first.sha256 = '0'.repeat(64);
    const checks = pinsFromManifest(m,process.cwd());
    if (replace === 'file') {
      const copy = join(await temp(t),'checkout-total.ts');
      await writeFile(copy,await readFile(checks.regression.path,'utf8')+' ');
      checks.regression.path = copy;
    }
    assert.deepEqual(await verifyCandidate({...r.config,checks},r.ctx),{outcome:'blocked',reasonCode:'CHECK_REPLACED'});
  });
}
