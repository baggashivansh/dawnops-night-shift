import type { ReportData } from '../report/data.ts';
import { hash } from '../verify/checks.ts';
import { negativeExample } from './negative.ts';

type Signals = ReportData['quality']['signals'];
type State = 'done' | 'pass' | 'fail' | 'blocked' | 'pending' | 'current';
type Status = 'PASS' | 'FAIL' | 'UNAVAILABLE' | 'REQUIRED' | 'UNCHANGED' | 'CHANGED' | 'APPROVED' | 'REJECTED';
interface Input { report: ReportData; negativeControls: unknown }

function provenance(report: ReportData) {
  if (report.repair.worker?.omegaStatus === 'replayed') {
    return {
      kind: 'DETERMINISTIC REPLAY' as const,
      detail: 'repair replayed from a captured real Tirion candidate; every downstream check was re-executed'
    };
  }
  return {
    kind: 'REAL NIGHT WATCH' as const,
    detail: 'repair produced by Tirion under Omega supervision'
  };
}

function lifecycle({ timeline, quality, review }: ReportData) {
  const event = (type: string) => timeline.find(item => item.type === type);
  function step(key: string, label: string, state: State, detail: string, type?: string) {
    return { key, label, state, detail, offsetMs: type ? event(type)?.offsetMs ?? null : null };
  }
  function milestone(key: string, label: string, type: string) {
    const source = event(type);
    return step(key, label, source ? 'done' : 'pending', source?.label ?? 'Not recorded', type);
  }
  const policy = quality.signals.patchPolicy;
  const verified = event('VERIFICATION_PASSED') ?? event('VERIFICATION_FAILED');
  const verificationState = verified ? (verified.type === 'VERIFICATION_PASSED' ? 'pass' : 'fail') : 'pending';
  const decision = { approved: 'done', rejected: 'fail', 'awaiting-review': 'current', 'not-ready': 'pending' } as const;
  return [
    milestone('detected', 'DETECTED', 'RUN_CREATED'),
    milestone('investigated', 'INVESTIGATED', 'INVESTIGATION_COMPLETED'),
    milestone('repairGenerated', 'REPAIR GENERATED', 'IMPLEMENTATION_COMPLETED'),
    step('patchPolicy', 'PATCH POLICY', policy.status === 'PASS' ? 'pass' : 'fail', policy.reasonCode ?? policy.status),
    step('verification', 'INDEPENDENT VERIFICATION', verificationState, verified?.label ?? 'Not recorded', verified?.type),
    step('qualityGate', 'QUALITY GATE', quality.overall === 'BLOCKED' ? 'blocked' : 'pass', quality.overall),
    step('humanReview', 'HUMAN REVIEW', decision[review.status], review.status, 'HUMAN_' + review.status.toUpperCase())
  ];
}

function check(key: string, label: string, status: Status, detail = '', value: string = status) {
  return { key, label, value, status, detail };
}

function tests(key: string, label: string, result: ReportData['verification']['suite']) {
  if (!result) return check(key, label, 'UNAVAILABLE');
  const counts = String(result.passCount) + ' / ' + String(result.caseCount);
  return check(key, label, result.pass ? 'PASS' : 'FAIL', result.checkId, counts);
}

function analysis(key: string, subject: string, signal: Signals['sonarCandidate']) {
  const [tool, ...metrics] = signal.detail?.split(' · ') ?? [];
  const sha = signal.analyzedSha?.slice(0, 12);
  const detail = [sha, ...metrics, signal.reasonCode].filter(Boolean).join(' · ');
  return check(key, `Static Analysis (Sonar ${subject})`, signal.status, detail, tool ?? signal.status);
}

function trust({ quality, review, verification }: ReportData) {
  const { patchPolicy, sonarCandidate, sonarSource, vortex } = quality.signals;
  const integrity = verification.candidateUnchanged;
  const decision = review.status === 'approved' ? 'APPROVED' : review.status === 'rejected' ? 'REJECTED' : 'REQUIRED';
  const trustLabel = review.status === 'approved' ? 'HUMAN-APPROVED' :
    review.status === 'awaiting-review' ? 'UNTRUSTED UNTIL HUMAN-APPROVED' : 'UNTRUSTED';
  return {
    patchLabel: 'AI-GENERATED PATCH',
    trustLabel,
    checks: [
      check('patchPolicy', 'Patch Policy', patchPolicy.status, patchPolicy.reasonCode ?? ''),
      tests('regression', 'Regression Check', verification.regression),
      tests('suite', 'Independent Suite', verification.suite),
      check('integrity', 'Candidate Integrity', integrity == null ? 'UNAVAILABLE' : integrity ? 'UNCHANGED' : 'CHANGED'),
      analysis('sonarCandidate', 'candidate', sonarCandidate),
      analysis('sonarSource', 'source', sonarSource),
      check('vortex', 'Vortex', 'UNAVAILABLE', [vortex.reasonCode, vortex.detail].filter(Boolean).join(' · ')),
      check('humanReview', 'Human Review', decision)
    ]
  };
}

function repairFacts({ worker, changes, changedPaths, diff }: ReportData['repair']) {
  const fileCount = changedPaths.length;
  const lineCount = changes.reduce((count, change) => count + Math.max(change.addedLines, change.removedLines), 0);
  const size = (n: number, unit: string) => String(n) + ' ' + unit + (n === 1 ? '' : 's');
  const summary = size(fileCount, 'file') + ' · ' + size(lineCount, 'line');
  return { worker: worker ? 'Tirion' : 'unknown', fileCount, lineCount, changedPaths, summary, diff };
}

function reviewFacts({ review, quality }: ReportData, repair: ReturnType<typeof repairFacts>) {
  const { status, approvalRequired, candidateSha, evidenceDigest } = review;
  const approvable = status === 'awaiting-review' && quality.overall === 'READY_FOR_REVIEW';
  const reason = quality.overall === 'BLOCKED' ? 'Quality gate blocked: ' + quality.blockedBy.join(', ') : 'Review: ' + status;
  return {
    status, approvalRequired, candidateSha, evidenceDigest,
    changedPaths: repair.changedPaths,
    patchSummary: repair.worker + ' · ' + repair.summary,
    verificationStatus: quality.signals.candidateVerified.status,
    qualityOverall: quality.overall,
    approvable,
    blockedReason: approvable ? null : reason,
    statement: 'Approval means this exact verified candidate has been human-approved. Nothing is merged or deployed.'
  };
}

export function buildControlData({ report, negativeControls }: Input) {
  const { run, incident, quality, verification, digests } = report;
  const repair = repairFacts(report.repair);
  const review = reviewFacts(report, repair);
  const status = quality.overall === 'BLOCKED' || review.status === 'not-ready' ? 'BLOCKED' :
    review.status.replace('-', ' ').toUpperCase();
  const fields = {
    product: { name: 'DawnOps', title: 'Night Shift Control Center', tagline: 'The autonomous night shift for software teams.' },
    provenance: provenance(report),
    shift: { status, runId: run.runId, lastEventAt: run.lastEventAt, blockedBy: quality.blockedBy },
    incident: {
      title: incident.checkId === 'checkout-total-v1' ? 'Checkout total regression' : incident.checkId,
      expectedCents: incident.primaryCase?.expected.totalCents ?? null,
      observedCents: incident.primaryCase?.observed.totalCents ?? null,
      failingCases: incident.failingCases
    },
    repair,
    lifecycle: lifecycle(report),
    trust: trust(report),
    negativeExample: negativeExample(negativeControls),
    review,
    timing: { detectedToVerifiedMs: verification.detectedToVerifiedMs, wholeRunMs: report.timeline.at(-1)?.offsetMs ?? null },
    digests
  };
  const controlDataSha256 = hash(JSON.stringify(fields));
  return structuredClone({ ...fields, digests: { ...digests, controlDataSha256 } });
}

export type ControlData = ReturnType<typeof buildControlData>;
