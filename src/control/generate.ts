import { randomUUID } from 'node:crypto';
import { chmod, link, lstat, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadReportData } from '../report/generate.ts';
import { invalid } from '../verify/schema.ts';
import { buildControlData } from './data.ts';
import { renderControlCenter } from './html.ts';

interface Sources { runDir: string; qualityPath: string; negativeControlsPath: string }
interface Options extends Sources { outDir: string }

function fail(): never {
  invalid('CONTROL_DATA_INVALID');
}

export async function loadControlData(options: Sources) {
  try {
    const report = await loadReportData(options);
    const negativeControls: unknown = JSON.parse(await readFile(options.negativeControlsPath, 'utf8'));
    return buildControlData({ report, negativeControls });
  } catch {
    fail();
  }
}

async function inspect(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

async function destination({ outDir, runDir }: Options) {
  const root = await realpath(runDir);
  const target = resolve(outDir);
  const missing: string[] = [];
  let parent = target;
  while (!(await inspect(parent))) {
    missing.push(parent);
    parent = dirname(parent);
  }
  const physical = await realpath(parent) + target.slice(parent.length);
  if (physical === root || physical.startsWith(root + sep)) fail();
  if (!(await lstat(parent)).isDirectory()) fail();
  for (const path of missing.reverse()) await mkdir(path, { mode: 0o700 });
  return realpath(target);
}

function output(dir: string, name: string, contents: string) {
  const target = join(dir, name);
  const prefix = target + '.' + randomUUID();
  return { target, contents, temp: prefix + '.tmp', backup: prefix + '.bak', saved: false, published: false };
}

type Output = ReturnType<typeof output>;

async function stage(file: Output) {
  const existing = await inspect(file.target);
  if (existing) {
    if (!existing.isFile()) fail();
    await link(file.target, file.backup);
    file.saved = true;
  }
  await writeFile(file.temp, file.contents, { flag: 'wx', mode: 0o600 });
  await chmod(file.temp, 0o644);
}

async function publish(files: Output[]) {
  try {
    for (const file of files) await stage(file);
    for (const file of files) {
      await rename(file.temp, file.target);
      file.published = true;
    }
  } catch (error) {
    for (const file of files) {
      if (!file.published) continue;
      if (file.saved) await rename(file.backup, file.target);
      else await rm(file.target);
      file.published = false;
    }
    throw error;
  } finally {
    for (const file of files) {
      await rm(file.temp, { force: true });
      if (file.saved && (!file.published || files.every(item => item.published))) await rm(file.backup, { force: true });
    }
  }
}

export async function generateControlCenter(options: Options) {
  const data = await loadControlData(options);
  const html = renderControlCenter(data, { kind: 'static' }, { report: 'morning-report.html' });
  const dir = await destination(options);
  const files = [
    output(dir, 'control-center.html', html),
    output(dir, 'control-data.json', JSON.stringify(data, null, 2) + '\n')
  ];
  const inputs = await Promise.all([realpath(options.qualityPath), realpath(options.negativeControlsPath)]);
  if (files.some(file => inputs.includes(file.target))) fail();
  await publish(files);
  return data;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const [runDir, qualityPath, negativeControlsPath, outDir] = process.argv.slice(2);
    if (!runDir || !qualityPath || !negativeControlsPath || !outDir || process.argv.length !== 6) fail();
    await generateControlCenter({ runDir, qualityPath, negativeControlsPath, outDir });
  } catch {
    console.error('CONTROL_DATA_INVALID: generation failed');
    process.exitCode = 1;
  }
}
