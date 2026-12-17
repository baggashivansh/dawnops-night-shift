import { isDeepStrictEqual } from 'node:util';
import { validateQualityGate, type QualityGate } from '../quality/gate.ts';
import type { EventType } from '../run/events.ts';
import { parseMorningSummary, type MorningSummary } from '../summary/morning.ts';
import { hash } from '../verify/checks.ts';
import { parseVerificationEvidence, type CheckFacts, type VerificationEvidence } from '../verify/evidence.ts';
import { date, invalid } from '../verify/schema.ts';

export interface ReportEvent {type:string; timestamp:string; sequence:number}
interface Input {
  summary:MorningSummary;
  quality:QualityGate;
  events:readonly ReportEvent[];
  verification:VerificationEvidence;
  diff:string|null;
}
const labels:Record<EventType,string> = {
  RUN_CREATED:'Run created', INVESTIGATION_STARTED:'Investigation started', INVESTIGATION_COMPLETED:'Regression detected',
  NO_ISSUE_FOUND:'No issue found', PLAN_CREATED:'Plan created', IMPLEMENTATION_STARTED:'Repair started',
  IMPLEMENTATION_COMPLETED:'Candidate produced', IMPLEMENTATION_FAILED:'Repair failed', VERIFICATION_STARTED:'Independent verification started',
  VERIFICATION_PASSED:'Independent verification passed', VERIFICATION_FAILED:'Independent verification failed',
  HUMAN_APPROVED:'Human approved', HUMAN_REJECTED:'Human rejected', RUN_ESCALATED:'Run escalated', RUN_BLOCKED:'Run blocked',
  RUN_RESUMED:'Run resumed', RUN_FAILED:'Run failed', RUN_CANCELLED:'Run cancelled'
};
export function inconsistent():never {
  invalid('REPORT_INCONSISTENT');
}
function timelineFor(events:readonly ReportEvent[],summary:MorningSummary) {
  if (events[0]?.timestamp!==summary.startedAt || events.at(-1)?.timestamp!==summary.lastEventAt) inconsistent();
  const expected = ['RUN_CREATED','INVESTIGATION_STARTED','INVESTIGATION_COMPLETED','PLAN_CREATED',
    'IMPLEMENTATION_STARTED','IMPLEMENTATION_COMPLETED','VERIFICATION_STARTED'];
  if (summary.verification.verdict==='pass') expected.push('VERIFICATION_PASSED');
  if (summary.humanReview.status==='approved') expected.push('HUMAN_APPROVED');
  if (summary.humanReview.status==='rejected') expected.push('HUMAN_REJECTED');
  let next = 0;
  const timeline = events.map(({type,timestamp,sequence},i)=>{
    if (!Object.hasOwn(labels,type) || !date(timestamp) || sequence!==i+1 || timestamp < (events[i-1]?.timestamp ?? '')) inconsistent();
    if (type===expected[next]) next++;
    return {label:labels[type as EventType],type,timestamp,offsetMs:Date.parse(timestamp)-Date.parse(summary.startedAt)};
  });
  if (next!==expected.length || events[0].type!=='RUN_CREATED') inconsistent();
  const passed = events.filter(e=>e.type==='VERIFICATION_PASSED');
  if (passed.length!==Number(summary.verification.verdict==='pass') || events.filter(e=>e.type==='RUN_CREATED').length!==1) inconsistent();
  if (summary.state.status==='AWAITING_REVIEW' && events.at(-1)?.type!=='VERIFICATION_PASSED') inconsistent();
  const decision = events.filter(e=>e.type==='HUMAN_APPROVED'||e.type==='HUMAN_REJECTED');
  if (decision.length!==Number(['approved','rejected'].includes(summary.humanReview.status))) inconsistent();
  return timeline;
}
function check(fact:CheckFacts|null,result:MorningSummary['verification']['suite']) {
  if (!fact) return result ? inconsistent() : null;
  const {checkId,checkSha256,passCount,caseCount} = fact;
  const counts = {checkId,passCount,caseCount,pass:caseCount===passCount};
  if (!isDeepStrictEqual(counts,result)) inconsistent();
  return {...counts,checkSha256};
}
function build({summary,quality,events,verification,diff}:Input) {
  parseMorningSummary(summary);
  const {runId,startedAt,lastEventAt,state,issue,patch,humanReview,summarySha256} = summary;
  const candidateSha = summary.candidate?.candidateSha ?? inconsistent();
  const {facts,factsSha256:evidenceDigest} = parseVerificationEvidence(verification,{expectedCandidateSha:candidateSha});
  const v = summary.verification;
  if (!patch || !isDeepStrictEqual(facts.candidate,{...summary.candidate,changedPaths:patch.changedPaths})
    || v.evidenceDigest!==evidenceDigest || v.verdict!==facts.verdict || v.previouslyFailingNowPass!==facts.previouslyFailingNowPass
    || (diff!==null && (typeof diff!=='string' || Buffer.byteLength(diff)>65536))) inconsistent();
  if (humanReview.approvedCandidateSha!==(humanReview.status==='approved'?candidateSha:null)
    || (humanReview.status!=='not-ready' && facts.verdict!=='pass')) inconsistent();
  const gate = validateQualityGate(quality,summary);
  const timeline = timelineFor(events,summary);
  const detected = timeline.find(e=>e.type==='INVESTIGATION_COMPLETED');
  const verified = timeline.find(e=>e.type==='VERIFICATION_PASSED');
  const detectedToVerifiedMs = detected && verified ? verified.offsetMs-detected.offsetMs : null;
  const fields = {
    schemaVersion:1 as const,
    shift:{status:state.status.replaceAll('_',' '),headline:"Your engineering team went home. DawnOps didn't."},
    run:{runId,startedAt,lastEventAt,attempt:state.attempt},
    incident:{...issue,primaryCase:issue.failingCases[0] ?? null},
    timeline,
    repair:{worker:summary.repair.worker,...patch,diff},
    verification:{regression:check(facts.regression,v.regression),suite:check(facts.suite,v.suite),
      previouslyFailingNowPass:facts.previouslyFailingNowPass,candidateUnchanged:facts.freeze.originalUnchanged,detectedToVerifiedMs},
    quality:{...gate,labels:{overall:gate.overall.replaceAll('_',' '),sonarCandidate:'Sonar candidate',sonarSource:'Sonar source',vortex:'Vortex'}},
    review:{status:humanReview.status,approvalRequired:humanReview.status!=='approved',candidateSha,evidenceDigest,
      approvalRule:'Approval is accepted only for the exact verified candidate and evidence digest'},
    digests:{summarySha256,qualityGateSha256:gate.qualityGateSha256,evidenceDigest,candidateSha}
  };
  const reportDataSha256 = hash(JSON.stringify(fields));
  return {...fields,digests:{...fields.digests,reportDataSha256}};
}
export function buildReportData(input:Input) {
  try {
    return structuredClone(build(input));
  } catch {
    inconsistent();
  }
}
export type ReportData = ReturnType<typeof buildReportData>;
