import type { AppendResult, FileLedger } from '../ledger/ledger.ts';
import type { Verified } from '../run/events.ts';

type Review = Verified & { actor: string };
type HumanAction<T> = (ledger: FileLedger, runId: string, op: T) => Promise<AppendResult>;
export const approve: HumanAction<Review> = (ledger, id, { actor, candidateSha, evidenceDigest }) =>
  ledger.appendHuman(id, { eventId: `${id}:human:approved`, type: 'HUMAN_APPROVED', payload: { actor, candidateSha, evidenceDigest } });

export const reject: HumanAction<Review & { reasonCode: string }> = (ledger, id, { actor, candidateSha, evidenceDigest, reasonCode }) =>
  ledger.appendHuman(id, { eventId: `${id}:human:rejected`, type: 'HUMAN_REJECTED', payload: { actor, candidateSha, evidenceDigest, reasonCode } });

export const cancel: HumanAction<{ actor: string; reasonCode: string }> = (ledger, id, { actor, reasonCode }) =>
  ledger.appendHuman(id, { eventId: `${id}:human:cancelled`, type: 'RUN_CANCELLED', payload: { actor, reasonCode } });

export const resumeBlocked: HumanAction<{ actor: string }> = async (ledger, id, { actor }) => {
  const { events } = await ledger.read(id);
  const blocks = events.filter(e => e.type === 'RUN_BLOCKED').length;
  return ledger.appendHuman(id, { eventId: `${id}:human:resumed:${String(blocks)}`, type: 'RUN_RESUMED', payload: { actor } });
};
