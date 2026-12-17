import { join } from 'node:path';
import type { FileLedger } from '../ledger/ledger.ts';
import type { Verified } from '../run/events.ts';
import { replay } from '../run/state.ts';
import { freezeCandidate, type FreezeOptions } from '../verify/freeze.ts';
import { approve, reject } from './review.ts';

type Decision = Verified & { ledger: FileLedger; runId: string; actor: string };
type Approval = Decision & Pick<FreezeOptions,'authoritative'|'policy'> & { workRoot: string };
type Code = 'NOT_AWAITING_REVIEW'|'CANDIDATE_MISMATCH'|'EVIDENCE_MISMATCH'|'CANDIDATE_CHANGED';
export class ApprovalRejectedError extends Error {
  readonly code: Code;
  constructor(code: Code) {
    super(code);
    this.code = code;
  }
}

async function binding({ledger,runId,candidateSha,evidenceDigest}: Decision) {
  const {status,candidate,verified} = replay((await ledger.read(runId)).events);
  if (status !== 'AWAITING_REVIEW' || !verified || candidate?.sha !== verified.candidateSha) {
    throw new ApprovalRejectedError('NOT_AWAITING_REVIEW');
  }
  if (candidateSha !== verified.candidateSha) throw new ApprovalRejectedError('CANDIDATE_MISMATCH');
  if (evidenceDigest !== verified.evidenceDigest) throw new ApprovalRejectedError('EVIDENCE_MISMATCH');
  return candidate;
}

// Identity is content-addressed: restoring identical bytes and modes restores eligibility.
export async function approveVerified(input: Approval) {
  const {workRoot,authoritative,policy,...decision} = input;
  const {ledger,runId} = decision;
  const {attempt,sha} = await binding(decision);
  try {
    await freezeCandidate({attemptDir:join(workRoot,runId,'attempt-'+String(attempt)),authoritative,
      expected:{candidateSha:sha},...(policy ? {policy} : {})});
  } catch {
    throw new ApprovalRejectedError('CANDIDATE_CHANGED');
  }
  return approve(ledger,runId,decision);
}

export async function rejectVerified(input: Decision & { reasonCode: string }) {
  const decision = {...input};
  await binding(decision);
  return reject(decision.ledger,decision.runId,decision);
}
