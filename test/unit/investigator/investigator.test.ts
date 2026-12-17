import assert from 'node:assert/strict';
import { copyFile, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { createInvestigator, inspectFixture, type InvestigatorConfig } from '../../../src/investigator/index.ts';
import { line, temp } from '../ledger/helpers.ts';
import { check, config, ctx, evidence, hash, output } from './helpers.ts';

const run = (options: InvestigatorConfig) => createInvestigator(options)(ctx);
await test('real investigation binds repeatable facts and detects a corrected copy', async t => {
  const options = await config(t);
  const { evidenceRoot, fixturesRoot, now } = options;
  const first = await run(options);
  assert.ok(first.outcome === 'issue');
  const saved = await evidence(evidenceRoot);
  assert.deepEqual(first, { outcome: 'issue', evidenceDigest: saved.factsSha256 });
  const { treeSha256 } = await inspectFixture(fixturesRoot, 'broken');
  assert.match(treeSha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(saved.facts, { ...output(true), kind: 'regression-investigation', verdict: 'issue',
    fixture: { name: 'broken', treeSha256 }, checkSha256: hash(await readFile(check)) });
  assert.equal(saved.inspectedAt, now().toISOString());
  assert.ok(saved.durationMs >= 0);
  assert.equal(saved.command.runtime, 'node');
  assert.match(saved.command.script, /^(?:src\/investigator\/)?checks\/checkout-total(?:\.ts)?$/);
  assert.ok(Array.isArray(saved.command.argv) && saved.command.argv.length > 0);
  assert.deepEqual(await run(options), first);
  await copyFile(join(fixturesRoot, 'clean/src/checkout.ts'), join(fixturesRoot, 'broken/src/checkout.ts'));
  const fixed = await run(options);
  assert.ok(fixed.outcome === 'clean');
  assert.notEqual(fixed.evidenceDigest, first.evidenceDigest);
  assert.equal((await evidence(evidenceRoot)).factsSha256, fixed.evidenceDigest);
  assert.equal((await run({ ...options, fixtureName: 'clean' })).outcome, 'clean');
});
const print = (broken: boolean) => `process.stdout.write(${JSON.stringify(line(output(broken)))})`;
await test('default permissions deny a sibling canary', async t => {
  const options = await config(t);
  const root = await temp(t);
  const canary = join(root, 'canary');
  await writeFile(canary, 'private');
  const checkPath = join(root, 'probe.mjs');
  await writeFile(checkPath, `import {readFileSync} from 'node:fs';
    try { readFileSync(${JSON.stringify(canary)}); process.exit(70); }
    catch (e) { if (e.code !== 'ERR_ACCESS_DENIED') throw e; ${print(false)}; }`);
  assert.equal((await run({ ...options, checkPath })).outcome, 'clean');
});
await test('infrastructure blocks without leaking details', async t => {
  const options = await config(t);
  const root = await temp(t);
  const checkPath = join(root, 'check.mjs');
  const pidFile = join(root, 'pid');
  async function blocked(reasonCode: string, overrides: Partial<InvestigatorConfig>) {
    assert.deepEqual(await run({ ...options, ...overrides }), { outcome: 'blocked', reasonCode });
  }
  await blocked('RUNTIME_UNAVAILABLE', { nodePath: join(root, 'missing') });
  for (const fixtureName of ['missing', '../escape']) await blocked('FIXTURE_INVALID', { fixtureName });
  await writeFile(options.evidenceRoot, 'not a directory');
  await blocked('EVIDENCE_WRITE_FAILED', {});
  const scripts = [
    ['CHECK_TIMEOUT', `import {writeFileSync} from 'node:fs'; writeFileSync(${JSON.stringify(pidFile)},String(process.pid));setInterval(()=>{},500)`],
    ['CHECK_OUTPUT_TOO_LARGE', "process.stdout.write('sentinel'.repeat(200000))"],
    ['CHECK_OUTPUT_MALFORMED', "console.log('sentinel')"],
    ['CHECK_OUTPUT_MALFORMED', 'process.stdout.write(Buffer.from([255]))'],
    ['CHECK_RESULT_MISMATCH', print(true)], ['CHECK_RESULT_MISMATCH', `${print(false)};process.exitCode=1`],
    ['CHECK_EXIT_UNEXPECTED', 'process.exitCode=2'], ['CHECK_EXIT_UNEXPECTED', 'process.exitCode=70'],
    ['CHECK_SIGNALED', "process.kill(process.pid,'SIGKILL')"],
    ['FIXTURE_CHANGED', `import {appendFileSync} from 'node:fs';appendFileSync('src/checkout.ts',' ');${print(false)}`],
  ] as const;
  for (const [reason, script] of scripts) {
    await writeFile(checkPath, `console.error('sentinel');${script}`);
    await blocked(reason, { checkPath, restrictFs: false, evidenceRoot: join(root, 'out'), timeoutMs: 1000 });
    if (reason === 'CHECK_TIMEOUT') {
      const pid = Number(await readFile(pidFile, 'utf8'));
      assert.ok(pid > 1);
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
    }
  }
});
