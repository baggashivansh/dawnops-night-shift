import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cli } from '../../../src/cli/cli.ts';

const context = { cwd: '.', env: {}, nodeVersion: process.version, clock: () => new Date(),
  runner: { run: () => assert.fail() } };

void test('serve requires a directory and rejects unsafe or malformed options', async () => {
  const dir = ['--dir', 'demo'];
  for (const flags of [[], ['--dir'], [...dir, '--host', 'localhost'], [...dir, '--unknown'],
    [...dir, ...dir], [...dir, '--actor', 'bad actor'], ...['-1', '65536', '1.5', '1x'].map(port => [...dir, '--port', port])]) {
    const result = await cli(['serve', ...flags], context);
    assert.equal(result.code, 2);
    assert.match(result.stderr, /Usage: dawnops serve --dir DIR/);
  }
});
