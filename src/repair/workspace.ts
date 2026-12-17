import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { inspectFixture } from '../investigator/fixture.ts';
import { snapshotTree } from './snapshot.ts';

interface WorkspaceOptions { fixturesRoot: string; fixtureName: string; attemptDir: string }
export async function createCandidateWorkspace({ fixturesRoot, fixtureName, attemptDir }: WorkspaceOptions) {
  if (!isAbsolute(attemptDir) || resolve(attemptDir) !== attemptDir || !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(basename(attemptDir))
    || await realpath(dirname(attemptDir)) !== dirname(attemptDir)) throw new Error('INVALID_ATTEMPT');
  const source = await inspectFixture(fixturesRoot, fixtureName);
  const tree = await snapshotTree(source.dir);
  if (tree.truncated) throw new Error('WORKSPACE_COPY_MISMATCH');
  const dir = join(attemptDir, 'candidate'), home = join(attemptDir, 'home');
  for (const path of [attemptDir, dir, home]) await mkdir(path, { mode: 0o700 });
  for (const entry of tree.entries) {
    if (basename(entry.path).toLowerCase() === '.git') throw new Error('INVALID_SOURCE');
    const path = join(dir, entry.path);
    if (entry.kind === 'dir') await mkdir(path, { mode: 0o700 });
    else if (entry.content) await writeFile(path, entry.content, { mode: 0o600, flag: 'wx' });
    else throw new Error('WORKSPACE_COPY_MISMATCH');
  }
  const { treeSha256: preTreeSha256 } = await inspectFixture(attemptDir, 'candidate');
  if (preTreeSha256 !== source.treeSha256) throw new Error('WORKSPACE_COPY_MISMATCH');
  return { dir, home, attemptDir, preTreeSha256, baseline: await snapshotTree(dir) };
}
