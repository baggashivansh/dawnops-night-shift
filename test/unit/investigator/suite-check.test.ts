import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { check, config } from './helpers.ts';
import { runBounded } from '../../../src/investigator/runner.ts';
import { parseCheckOutput } from '../../../src/investigator/result.ts';

await test('suite catches discounted tax and rounding beyond the regression',async t=>{
  const {fixturesRoot} = await config(t);
  const clean = join(fixturesRoot,'clean');
  const file = join(clean,'src/checkout.ts');
  const suite = check.replace('checkout-total','checkout-suite');
  async function run(dir:string, code:number, script=suite) {
    const r = await runBounded({command:process.execPath,args:['--permission',`--allow-fs-read=${script}`,
      `--allow-fs-read=${dir}`,'--no-warnings',script,dir],cwd:dir,env:{},timeoutMs:10000,maxStdoutBytes:8192,maxStderrBytes:8192});
    assert.equal(r.kind,'exited');
    assert.equal(r.exitCode,code);
    if (code===70) return [];
    const result = parseCheckOutput(r.stdout);
    assert.equal(result.checkId,script===suite?'checkout-suite-v1':'checkout-total-v1');
    assert.equal(result.cases.length,script===suite?16:4);
    return result.cases.filter(c=>!c.pass).map(c=>c.id);
  }
  assert.deepEqual(await run(clean,0),[]);
  const failures = await run(join(fixturesRoot,'broken'),1);
  for (const id of ['ten-percent-discount-tax-on-discounted-subtotal','discount-rounds-half-up','full-discount',
    'half-price-keeps-free-shipping','discount-lands-on-threshold','mixed-lines-with-discount']) assert.ok(failures.includes(id));
  assert.ok(!failures.includes('no-discount-free-shipping'));
  await writeFile(file,(await readFile(file,'utf8')).replace('taxCents = Math.round','taxCents = Math.floor'));
  assert.deepEqual(await run(clean,0,check),[]);
  assert.deepEqual(await run(clean,1),['one-cent-below-threshold','tax-rounds-up']);
  await writeFile(file,'throw new Error()');
  await run(clean,70);
});
