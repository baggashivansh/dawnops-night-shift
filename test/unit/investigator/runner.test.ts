import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { runBounded, type RunSpec } from '../../../src/investigator/runner.ts';
import { temp } from '../ledger/helpers.ts';

function spec(cwd: string, script: string): RunSpec {
  return { command: process.execPath, cwd, args: ['-e', script], timeoutMs: 5000,
    maxStdoutBytes: 1024, maxStderrBytes: 1024, env: {} };
}
await test('literal argv, isolated env and exit capture', async t => {
  const cwd = await temp(t);
  const args = ['a;b', '$(echo x)', '`echo y`', 'two words'];
  const script = 'console.log(JSON.stringify([process.argv.slice(1), Object.keys(process.env)]));console.error("err")';
  const options = spec(cwd, script);
  const key = `M2_PARENT_${String(process.pid)}`;
  process.env[key] = 'canary';
  try {
    assert.deepEqual(await runBounded({ ...options, args: [...options.args, ...args], env: { ONLY: 'yes' } }),
      { kind: 'exited', exitCode: 0, stdout: JSON.stringify([args, ['ONLY']]) + '\n', stderr: 'err\n' });
  } finally { Reflect.deleteProperty(process.env, key); }
  assert.deepEqual(await runBounded(spec(cwd, 'process.exit(7)')), { kind: 'exited', exitCode: 7, stdout: '', stderr: '' });
  assert.deepEqual(await runBounded({ ...options, command: join(cwd, 'absent') }), { kind: 'spawn-failed', code: 'ENOENT' });
  for (const stream of ['stdout', 'stderr']) {
    assert.deepEqual(await runBounded(spec(cwd, `process.${stream}.write(Buffer.from([255]))`)),
      { kind: 'spawn-failed', code: 'OUTPUT_NOT_UTF8' });
  }
});
const resources = () => process.getActiveResourcesInfo().filter(r => /Process|Timeout|PipeWrap/.test(r)).sort();
for (const mode of ['timeout', 'stdout', 'stderr']) {
  await test(`reap process group on ${mode}`, async t => {
    const cwd = await temp(t);
    const before = resources();
    const script = `const child = require('node:child_process').spawn(process.execPath, ['-e','setInterval(()=>{},1000)'], {stdio:'ignore'});
      require('node:fs').writeFileSync('pids', process.pid + ' ' + child.pid);
      setInterval(()=>{},1000);
      ${mode === 'timeout' ? '' : `process.${mode}.write('é'.repeat(600))`}`;
    let settlements = 0;
    const result = await runBounded({ ...spec(cwd, script), timeoutMs: 1200 }).finally(() => { settlements++; });
    assert.deepEqual(result, mode === 'timeout' ? { kind: 'timeout' } : { kind: 'output-too-large', stream: mode });
    const pids = (await readFile(join(cwd, 'pids'), 'utf8')).split(' ').map(Number);
    assert.equal(pids.length, 2);
    await sleep(100);
    for (const pid of pids) {
      assert.ok(Number.isInteger(pid) && pid > 1);
      assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
    }
    assert.equal(settlements, 1);
    assert.deepEqual(resources(), before);
  });
}
