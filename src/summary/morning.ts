import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { factsDigest, type Evidence } from '../investigator/evidence.ts';
import type { FileLedger } from '../ledger/ledger.ts';
import { readValidatedInvestigation } from '../repair/index.ts';
import { isRunId } from '../run/events.ts';
import { replay } from '../run/state.ts';
import { hash, isHash, parseVerificationEvidence, readReceipt, type CheckFacts } from '../verify/index.ts';
import { binding, bool, code, count, date, id, list, matches, nullable, one, relativePath, shape } from '../verify/schema.ts';
import { inconsistent, receipts } from './receipts.ts';

interface Sources {
  ledger: FileLedger;
  runId: string;
  evidenceRoot: string;
  workRoot: string;
  verifyRoot: string;
  attempt: number;
}
const fixtureName = matches(/^[A-Za-z0-9][\w.-]{0,63}(?:\/[A-Za-z0-9][\w.-]{0,63}){0,2}$/);
async function load({ledger,runId,evidenceRoot,workRoot,verifyRoot,attempt}: Sources) {
  if (!isRunId(runId) || !Number.isSafeInteger(attempt) || attempt < 1) inconsistent();
  const {events} = await ledger.read(runId);
  const state = replay(events);
  if (state.attemptsStarted && state.attemptsStarted !== attempt) inconsistent();
  const raw = await readReceipt(join(evidenceRoot,runId,'investigation.json')) as Evidence;
  const name = raw.facts.fixture.name;
  if (!fixtureName(name)) inconsistent();
  const issue = await readValidatedInvestigation({evidenceRoot,investigator:{fixtureName:name}},runId);
  const investigation = events.find(e=>e.type==='INVESTIGATION_COMPLETED');
  if (!issue || factsDigest(issue) !== investigation?.payload.evidenceDigest) inconsistent();
  if (!state.attemptsStarted) return {events,issue,record:null,candidate:null,verification:null};
  const implemented = events.findLast(e=>e.type==='IMPLEMENTATION_COMPLETED' && e.payload.attempt===attempt);
  const sha = implemented?.type === 'IMPLEMENTATION_COMPLETED' ? implemented.payload.candidateSha : null;
  const folder = join(runId,'attempt-'+String(attempt));
  const {candidate,record} = await receipts(join(workRoot,folder),attempt,sha);
  if (candidate && candidate.identity.preTreeSha256 !== issue.fixture.treeSha256) inconsistent();
  const data = await readReceipt(join(verifyRoot,folder,'verification.json')).catch((error:unknown)=>{
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    return inconsistent();
  });
  const verification = data === null ? null : parseVerificationEvidence(data,{expectedCandidateSha:sha ?? ''});
  if (verification && !isDeepStrictEqual({schemaVersion:1,...verification.facts.candidate},candidate?.identity)) inconsistent();
  const passed = state.verified;
  if (passed && (passed.candidateSha !== sha || passed.evidenceDigest !== verification?.factsSha256)) inconsistent();
  if ((verification?.facts.verdict === 'pass') !== !!passed) inconsistent();
  if (state.blocked && sha && (verification?.facts.verdict !== 'blocked' || verification.facts.reasonCode !== state.blocked.reasonCode)) inconsistent();
  const failure = events.findLast(e=>e.type==='VERIFICATION_FAILED' && e.payload.attempt===attempt);
  if (failure?.type === 'VERIFICATION_FAILED' && (verification?.facts.verdict !== 'fail' || verification.facts.reasonCode !== failure.payload.reasonCode)) inconsistent();
  return {events,issue,record,candidate,verification};
}
export async function loadMorningSummaryInputs(options: Sources) {
  try { return await load(options); }
  catch { return inconsistent(); }
}
export type MorningInputs = Awaited<ReturnType<typeof loadMorningSummaryInputs>>;
function result(check?: CheckFacts|null) {
  if (!check) return null;
  const {checkId,passCount,caseCount} = check;
  return {checkId,passCount,caseCount,pass:passCount===caseCount};
}
function reviewStatus(status:string) {
  switch (status) {
    case 'AWAITING_REVIEW': return 'awaiting-review' as const;
    case 'SUCCEEDED': return 'approved' as const;
    case 'REJECTED': return 'rejected' as const;
    default: return 'not-ready' as const;
  }
}
export function buildMorningSummary({events,issue,record,candidate,verification}: MorningInputs) {
  const state = replay(events);
  const startedAt = events[0]?.timestamp ?? inconsistent();
  const lastEventAt = events.at(-1)?.timestamp ?? inconsistent();
  const worker = record?.worker;
  const identity = candidate?.identity;
  const facts = verification?.facts;
  const changes = candidate?.policy.changes.map(({path,addedLines,removedLines})=>({path,addedLines,removedLines})) ?? [];
  const fields = {schemaVersion:1 as const,runId:state.runId,startedAt,lastEventAt,
    state:{status:state.status,terminal:state.terminal,blockedReasonCode:state.blocked?.reasonCode ?? null,attempt:state.attemptsStarted || null},
    issue:{checkId:issue.checkId,fixture:issue.fixture.name,failingCases:issue.cases.filter(c=>!c.pass)
      .map(({id,expected,observed})=>({id,expected,observed}))},
    repair:{attempted:state.attemptsStarted>0,worker:worker ? {omegaStatus:worker.omega?.status ?? null,tirionOutcome:worker.tirion?.outcome ?? null,
      tirionExitClassification:worker.tirion?.exitClassification ?? null,durationMs:worker.durationMs,toolCalls:worker.tirion?.toolCalls ?? null,
      watchdogFired:worker.outcome==='watchdog-killed',sweptProcesses:worker.sweptProcesses} : null},
    patch:record ? {changedPaths:record.changedPaths,changes,totalChangedLines:record.changedLinesTotal,policyAccepted:candidate?.policy.accepted ?? false,
      policyViolationCodes:record.violations.map(v=>v.code)} : null,
    verification:{verdict:facts?.verdict ?? 'not-run' as const,reasonCode:facts?.reasonCode ?? null,
      regression:result(facts?.regression),suite:result(facts?.suite),previouslyFailingNowPass:facts?.previouslyFailingNowPass ?? null,
      totalDurationMs:verification?.meta.totalDurationMs ?? null,evidenceDigest:verification?.factsSha256 ?? null},
    candidate:identity ? {candidateSha:identity.candidateSha,preTreeSha256:identity.preTreeSha256,
      postTreeSha256:identity.postTreeSha256,patchSha256:identity.patchSha256} : null,
    humanReview:{status:reviewStatus(state.status),approvedCandidateSha:state.decision?.kind==='APPROVED' ? state.decision.candidateSha : null}};
  return {...fields,summarySha256:hash(JSON.stringify(fields))};
}
export type MorningSummary = ReturnType<typeof buildMorningSummary>;
const totals = shape({subtotalCents:count,discountCents:count,taxCents:count,shippingCents:count,totalCents:count});
const resultSchema = nullable(shape({checkId:id,passCount:count,caseCount:count,pass:bool}));
const token = nullable(matches(/^[\w.-]{1,128}$/));
const schema = shape({schemaVersion:one(1),runId:isRunId,startedAt:date,lastEventAt:date,
  state:shape({status:one('QUEUED','INVESTIGATING','PLANNED','IMPLEMENTING','VERIFYING','BLOCKED','AWAITING_REVIEW',
    'SUCCEEDED','CLEAN','ESCALATED','FAILED','REJECTED','CANCELLED'),terminal:bool,blockedReasonCode:nullable(code),attempt:nullable(count)}),
  issue:shape({checkId:id,fixture:fixtureName,failingCases:list(shape({id,expected:totals,observed:totals}))}),
  repair:shape({attempted:bool,worker:nullable(shape({omegaStatus:token,tirionOutcome:token,tirionExitClassification:token,
    durationMs:count,toolCalls:nullable(count),watchdogFired:bool,sweptProcesses:count}))}),
  patch:nullable(shape({changedPaths:list(relativePath),changes:list(shape({path:relativePath,addedLines:count,removedLines:count})),
    totalChangedLines:count,policyAccepted:bool,policyViolationCodes:list(code)})),
  verification:shape({verdict:one('pass','fail','blocked','not-run'),reasonCode:nullable(code),regression:resultSchema,suite:resultSchema,
    previouslyFailingNowPass:nullable(bool),totalDurationMs:nullable(count),evidenceDigest:nullable(isHash)}),
  candidate:nullable(shape(binding)),humanReview:shape({status:one('not-ready','awaiting-review','approved','rejected'),approvedCandidateSha:nullable(isHash)}),
  summarySha256:isHash});
export function parseMorningSummary(json:unknown): MorningSummary {
  let data: unknown;
  try { data = typeof json === 'string' ? JSON.parse(json) as unknown : json; }
  catch { inconsistent(); }
  if (!schema(data)) inconsistent();
  const summary = data as MorningSummary;
  const {summarySha256,...fields} = summary;
  if (hash(JSON.stringify(fields)) !== summarySha256 || reviewStatus(fields.state.status) !== fields.humanReview.status) inconsistent();
  for (const check of [fields.verification.regression,fields.verification.suite]) {
    if (check && (!check.caseCount || check.passCount > check.caseCount || check.pass !== (check.passCount === check.caseCount))) inconsistent();
  }
  return summary;
}
