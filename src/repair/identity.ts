import { createHash } from 'node:crypto';
import { inspectFixture } from '../investigator/fixture.ts';
import { byteOrder } from './snapshot.ts';
import type { Change } from './policy.ts';

function digest(value: unknown) { return createHash('sha256').update(JSON.stringify(value)).digest('hex'); }
export function computePatchSha256(changes: readonly Change[]) {
  return digest([...changes].sort((a,b) => byteOrder(a.path,b.path))
    .map(({path,op,beforeSha256,afterSha256,addedLines,removedLines}) => ({path,op,beforeSha256,afterSha256,addedLines,removedLines})));
}
interface Binding { preTreeSha256: string; postTreeSha256: string; patchSha256: string; changedPaths: readonly string[] }
export function candidateIdentity({preTreeSha256,postTreeSha256,patchSha256,changedPaths}: Binding) {
  const fields = { schemaVersion: 1 as const, preTreeSha256, postTreeSha256, patchSha256, changedPaths: [...changedPaths].sort(byteOrder) };
  return { ...fields, candidateSha: digest(fields) };
}
export class CandidateMutatedError extends Error {
  readonly code = 'CANDIDATE_MUTATED';
  constructor() { super('CANDIDATE_MUTATED'); }
}
export async function assertCandidateUnchanged(root: string, name: string, identity: Binding) {
  const fixture = await inspectFixture(root,name).catch(() => null);
  if (fixture?.treeSha256 !== identity.postTreeSha256) throw new CandidateMutatedError();
}
