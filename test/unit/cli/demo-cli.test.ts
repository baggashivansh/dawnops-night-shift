import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cli } from '../../../src/cli/cli.ts';

const context = { cwd: '.', env: {}, nodeVersion: process.version, clock: () => new Date(2026,11,31,12),
  runner: { run: () => assert.fail() } };

void test('demo and schedule reject malformed flags', async () => {
  for (const args of [['demo','--mode','fake'],['demo','--out'],['demo','--unknown'],['schedule'],
    ['schedule','--at','24:00'],['schedule','--force'],['demo','--force','--force']]) {
    assert.equal((await cli(args,context)).code,2);
  }
  assert.match((await cli(['serve'],context)).stderr,/serve: not available in this build phase/);
});

void test('real preflight fails closed', async () => {
  const result = await cli(['demo'],context,{ prerequisites: () => Promise.resolve(false) });
  assert.equal(result.code,1);
  assert.match(result.stderr,/use --mode replay to replay the captured Tirion candidate/);
});

void test('schedule CLI prints local target without preflight', async () => {
  const result = await cli(['schedule','--at','11:00','--dry-run'],context,{ prerequisites: () => assert.fail() });
  assert.equal(result.code,0);
  assert.match(result.stdout,/2027-01-01T11:00:00.*mode real/);
});
