import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { inspectFixture } from '../investigator/fixture.ts';
import { assertCandidateUnchanged, candidateIdentity, computePatchSha256, evaluatePatch, snapshotTree,
  type PatchPolicy } from '../repair/index.ts';

export type Identity = ReturnType<typeof candidateIdentity>;
export interface FreezeOptions {
  authoritative: { fixturesRoot: string; fixtureName: string };
  attemptDir: string;
  expected: { candidateSha: string };
  policy?: PatchPolicy;
}
export class FreezeError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
function changed(): never { throw new FreezeError('CANDIDATE_CHANGED'); }
export const isHash = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
export async function readReceipt(path: string): Promise<unknown> {
  const info = await lstat(path);
  if (!info.isFile() || info.size > 131072) throw new Error('INVALID_RECEIPT');
  return JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(await readFile(path))) as unknown;
}
async function receipt(dir: string) {
  const data = await readReceipt(join(dir,'candidate.json')).catch(() => null);
  if (data && typeof data === 'object' && 'identity' in data && data.identity && typeof data.identity === 'object') {
    const id = data.identity as Partial<Identity>;
    if (id.schemaVersion === 1 && isHash(id.candidateSha) && isHash(id.patchSha256) && isHash(id.preTreeSha256)
      && isHash(id.postTreeSha256) && Array.isArray(id.changedPaths) && id.changedPaths.every(p => typeof p === 'string')) return id;
  }
  throw new FreezeError('CANDIDATE_RECEIPT_INVALID');
}
export async function freezeCandidate({authoritative,attemptDir,expected,policy}: FreezeOptions) {
  const post = await inspectFixture(attemptDir,'candidate').catch(changed);
  const pre = await inspectFixture(authoritative.fixturesRoot,authoritative.fixtureName);
  const baseline = await snapshotTree(pre.dir);
  // M3 creates its baseline with private modes, independently of the checkout umask.
  for (const entry of baseline.entries) entry.mode = entry.kind === 'dir' ? 0o700 : 0o600;
  const snapshot = await snapshotTree(post.dir);
  const {changes,violations} = evaluatePatch(baseline,snapshot,policy);
  const recorded = await receipt(attemptDir);
  if (recorded.postTreeSha256 !== post.treeSha256) changed();
  if (violations.length && !(violations.length === 1 && violations[0]?.code === 'EMPTY_PATCH')) {
    throw new FreezeError('CANDIDATE_POLICY_VIOLATION');
  }
  const identity = candidateIdentity({preTreeSha256:pre.treeSha256,postTreeSha256:post.treeSha256,
    patchSha256:computePatchSha256(changes),changedPaths:changes.map(change => change.path)});
  if (expected.candidateSha !== identity.candidateSha || !isDeepStrictEqual(recorded,identity)) changed();
  return {identity,frozen:{treeSha256:post.treeSha256},baseline,snapshot};
}
export function assertFrozenUnchanged(attemptDir: string, identity: Identity) {
  return assertCandidateUnchanged(attemptDir,'candidate',identity).catch(changed);
}
