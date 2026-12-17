#!/usr/bin/env node
import { runner } from '../doctor/exec.ts';
import { cli } from './cli.ts';

try {
  const result = await cli(process.argv.slice(2), {
    runner, cwd: process.cwd(), env: process.env, nodeVersion: process.version, clock: () => new Date(),
  });
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.code;
} catch {
  process.stderr.write('Doctor unavailable\n');
  process.exitCode = 1;
}
