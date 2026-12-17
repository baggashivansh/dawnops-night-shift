import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cli } from '../../src/cli/cli.ts';
import { doctor } from '../../src/doctor/run.ts';
import type { Context } from '../../src/doctor/types.ts';

const context: Context = {
  cwd: '.', env: {}, nodeVersion: '22.17.0', clock: () => new Date(0),
  runner: {
    run(file, args) {
      const exitCode = args.includes('check-ignore') || file === 'npm' ? 1 : 0;
      return Promise.resolve({ exitCode, stdout: 'CANARY invalid', stderr: 'CANARY', timedOut: false });
    },
  },
};

await test('tracked env, missing ignores, invalid worktree, version and auth fail closed', async () => {
  const report = await doctor(context);
  for (const id of ['node.version', 'npm.version', 'workspace.env-tracked', 'workspace.worktree',
    'workspace.ignore-env', 'workspace.ignore-omega', 'workspace.ignore-tirion', 'tirion.auth']) {
    assert.equal(report.checks.find(c => c.id === id)?.status, 'fail', id);
  }
  assert.equal(report.checks.find(c => c.id === 'vortex.phase')?.status, 'unknown');
  assert.equal((await cli(['doctor'], context)).code, 1);
  assert.doesNotMatch(JSON.stringify(report), /CANARY/u);
});

await test('runner exceptions never escape or leak; unknown alone blocks readiness', async () => {
  const broken = { ...context, nodeVersion: '22.18.0', runner: {
    run: () => Promise.reject(new Error('CANARY exception')),
  } };
  const report = await doctor(broken);
  assert.equal(report.summary.fail, 0);
  assert.equal(report.summary.unknown, 16);
  for (const args of [['doctor'], ['doctor', '--json']]) {
    const result = await cli(args, broken);
    assert.equal(result.code, 1);
    assert.doesNotMatch(JSON.stringify(result), /CANARY/u);
  }
});
