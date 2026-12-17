import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cli } from '../../src/cli/cli.ts';
import { doctor } from '../../src/doctor/run.ts';
import type { Context, Result } from '../../src/doctor/types.ts';
import { chatgptAuthenticated, noProviders, supportedNode, vortexPhase } from '../../src/doctor/parse.ts';

const generatedAt = '2026-12-17T01:00:00.000Z';
const outputs = new Map(Object.entries({
  'npm --version': '10.9.0',
  'git --version': 'git version 2.50.0',
  'omega --version': '1.3.0',
  'omega auth status': 'No model providers configured',
  'tirion --version': 'tirion 0.4.0.980 CANARY_build',
  'tirion auth status': 'chatgpt CANARY_account ok',
  'gh --version': 'gh version 2.70.0',
  'gh auth status': 'CANARY_identity',
  'tirion vortex status --json': '{"data":{"phase":"ready","token":"CANARY_payload"}}',
  'git rev-parse --is-inside-work-tree': 'true',
  'git branch --show-current': 'main',
  'git --no-optional-locks status --porcelain': ' M CANARY_path\n?? CANARY_other\n',
  'git check-ignore -q .omega/x': '',
  'git check-ignore -q .tirion/x': '',
  'git check-ignore -q .env': '',
  'git ls-files --error-unmatch .env': '',
}));

function fake(change: (command: string) => Partial<Result> = () => ({})): Context {
  return {
    cwd: '/fixture', clock: () => new Date(generatedAt), nodeVersion: 'v22.18.0',
    env: { SONAR_TOKEN: 'CANARY_sonar', SONAR_ORGANIZATION: 'org', SONAR_PROJECT_KEY: 'project',
      GITHUB_TOKEN: 'CANARY_github', OPENAI_API_KEY: 'CANARY_api' },
    runner: {
      run(file, args, options) {
        const command = [file, ...args].join(' ');
        const stdout = outputs.get(command);
        if (stdout === undefined || options.cwd !== '/fixture') throw new Error('unexpected probe');
        return Promise.resolve({ stdout, stderr: 'CANARY_stderr', timedOut: false,
          exitCode: command.includes('ls-files') ? 1 : 0, ...change(command) });
      },
    },
  };
}

await test('parsers enforce token boundaries, node range and phase shape', () => {
  for (const version of ['22.17.9', '23.0.0', '20.19.0']) assert.equal(supportedNode(version), false);
  assert.ok(supportedNode('22.18.0'));
  assert.ok(chatgptAuthenticated('other fail\n chatgpt\tuser ok \r\n'));
  for (const line of ['other chatgpt ok', 'chatgpt okay', 'chatgpt\nother ok', 'chatgpt2 ok']) {
    assert.equal(chatgptAuthenticated(line), false);
  }
  assert.ok(noProviders('status: No model providers configured'));
  assert.equal(noProviders('provider'), false);
  assert.equal(vortexPhase('{"data":{"phase":"starting"}}'), 'starting');
  for (const bad of ['not JSON', 'null', '{}', '{"data":null}', '{"data":{"phase":3}}',
    '{"data":{"phase":"/CANARY_path"}}']) assert.equal(vortexPhase(bad), undefined);
});

await test('stable successful report, dirty count and sanitized CLI output', async () => {
  const report = await doctor(fake());
  assert.equal(report.schemaVersion, 1);
  assert.equal(report.generatedAt, generatedAt);
  assert.deepEqual(report.summary, { ok: 20, warn: 0, fail: 0, unknown: 0 });
  assert.equal(report.checks.find(c => c.id === 'git.dirty')?.summary, '2');
  for (const args of [['doctor'], ['doctor', '--json']]) {
    const result = await cli(args, fake());
    assert.equal(result.code, 0);
    assert.doesNotMatch(JSON.stringify(result), /CANARY/u);
    if (args.length === 2) assert.deepEqual(JSON.parse(result.stdout), report);
    else assert.match(result.stdout, /\[ok\] git.branch: main/u);
  }
});

await test('only non-blank Sonar values count as set and remain private', async () => {
  const context = fake();
  context.env = { SONAR_TOKEN: ' CANARY_token ', SONAR_ORGANIZATION: '', SONAR_PROJECT_KEY: ' \t\n' };
  const report = await doctor(context);
  assert.deepEqual(report.checks.filter(c => c.category === 'sonar').map(c => [c.id, c.status, c.summary]), [
    ['sonar.SONAR_TOKEN', 'ok', 'set'],
    ['sonar.SONAR_ORGANIZATION', 'warn', 'not set'],
    ['sonar.SONAR_PROJECT_KEY', 'warn', 'not set'],
  ]);
  for (const args of [['doctor'], ['doctor', '--json']]) {
    assert.doesNotMatch(JSON.stringify(await cli(args, context)), /CANARY/u);
  }
});

for (const [exitCode, stdout, status, summary] of [
  [1, '{"data":{"phase":"disabled"}}', 'warn', 'disabled'],
  [1, 'invalid CANARY', 'warn', 'command failed'],
  [0, '{"data":{"phase":"ready"}}', 'ok', 'ready'],
] as const) {
  await test(`vortex exit ${String(exitCode)} reports ${summary}`, async () => {
    const report = await doctor(fake(command => command.includes('vortex') ? { exitCode, stdout } : {}));
    assert.deepEqual(report.checks.find(c => c.id === 'vortex.phase'), {
      id: 'vortex.phase', category: 'vortex', status, summary,
    });
  });
}

await test('usage never echoes arguments', async () => {
  for (const args of [[], ['CANARY_command'], ['doctor', '--bad'], ['doctor', '--json', '--json']]) {
    const result = await cli(args, fake());
    assert.equal(result.code, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^Usage:/u);
    assert.doesNotMatch(result.stderr, /CANARY/u);
  }
});

await test('every command distinguishes missing programs from inconclusive probes', async () => {
  for (const change of [{ spawnError: 'ENOENT' }, { timedOut: true }, { exitCode: null },
    { spawnError: 'EIO' }]) {
    const report = await doctor(fake(() => change));
    assert.equal(report.ok, false);
    for (const check of report.checks) {
      if (['sonar', 'node'].includes(check.category)) continue;
      const optional = ['github', 'vortex'].includes(check.category);
      assert.equal(check.status, change.spawnError === 'ENOENT' ? (optional ? 'warn' : 'fail') : 'unknown');
    }
  }
});

await test('drift, provider review, optional tools and absent sonar keys only warn', async () => {
  const context = fake(command => {
    if (command.startsWith('gh ')) return { exitCode: 1 };
    if (command.includes('vortex')) return { stdout: '{"data":{"phase":"offline"}}' };
    if (command.startsWith('omega auth')) return { stdout: 'CANARY_provider' };
    if (/^(omega|tirion) --version/u.test(command)) return { stdout: '2.0.0' };
    return {};
  });
  context.env = {};
  const report = await doctor(context);
  assert.equal(report.summary.warn, 9);
  assert.equal((await cli(['doctor'], context)).code, 0);
  assert.doesNotMatch(JSON.stringify(report), /CANARY/u);
});
