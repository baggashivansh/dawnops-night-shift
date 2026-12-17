#!/usr/bin/env node
import { lstat, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';

async function replay() {
  const args = process.argv.slice(2);
  const task = args.indexOf('--task-file');
  if (task >= 0 && !args[task + 1]) throw new Error('INVALID_TASK');
  const index = args.indexOf('--cwd');
  const cwd = args[index + 1];
  if (index < 0 || !cwd || !isAbsolute(cwd) || basename(cwd) !== 'candidate' || await realpath(cwd) !== cwd) {
    throw new Error('INVALID_WORKSPACE');
  }
  const target = join(cwd,'src/checkout.ts');
  if (!(await lstat(join(cwd,'src'))).isDirectory()) throw new Error('INVALID_SOURCE');
  const file = await lstat(target);
  if (!file.isFile() || file.nlink !== 1) throw new Error('INVALID_TARGET');
  const source = resolve(import.meta.dirname,'../../evidence/m4/canonical-run/attempt-1/candidate-src/checkout.ts.txt');
  const capture = await lstat(source);
  if (!capture.isFile() || capture.size > 65536 || await realpath(source) !== source) throw new Error('INVALID_CAPTURE');
  const bytes = await readFile(source);
  if (bytes.length > 65536) throw new Error('INVALID_CAPTURE');
  await writeFile(target,bytes);
  // Pinned from attempt-1/attempt.json: the worker reads only the captured source, never another receipt.
  const session = 'sess_dd8d0738c3f89aec';
  const status = 'replayed';
  const stdout = { outcome: { status }, exit_classification: status,
    session_id: /^[\w.-]{1,128}$/.test(session) ? session : 'unknown', tools: { calls: 0 } };
  process.stdout.write(JSON.stringify({ status, result: { status, exitCode: 0, timedOut: false, stdout } }) + '\n');
}

try {
  await replay();
} catch {
  process.exitCode = 2;
}
