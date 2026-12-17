import { hash, type runVerificationCheck } from './checks.ts';
import { isHash, type Identity } from './freeze.ts';
import { binding, bool, code, count, date, id, invalid, list, nullable, one, relativePath, shape } from './schema.ts';

type Completed = Exclude<Awaited<ReturnType<typeof runVerificationCheck>>,{kind:'blocked'}>;
export function buildCheckFacts({checkId,checkSha256,exitCode,resultSha256,cases}: Completed) {
  return {checkId,checkSha256,exitCode,resultSha256,caseCount:cases.length,passCount:cases.filter(c => c.pass).length,
    cases:cases.map(({id,pass}) => ({id,pass}))};
}
export type CheckFacts = ReturnType<typeof buildCheckFacts>;
export interface Facts {
  schemaVersion: 1;
  kind: 'candidate-verification';
  candidate: Omit<Identity,'schemaVersion'>;
  freeze: {treeSha256Before:string; treeSha256After:string|null; originalUnchanged:boolean|null};
  regression: CheckFacts|null;
  suite: CheckFacts|null;
  previouslyFailingNowPass: boolean|null;
  verdict: 'pass'|'fail'|'blocked';
  reasonCode: string|null;
}
export interface Meta {
  startedAt: string;
  endedAt: string;
  regressionDurationMs: number|null;
  suiteDurationMs: number|null;
  totalDurationMs: number;
}
export interface VerificationEvidence {schemaVersion:1; facts:Facts; factsSha256:string; meta:Meta}
export function buildFacts(input: Omit<Facts,'schemaVersion'|'kind'>): Facts {
  const {candidateSha,preTreeSha256,postTreeSha256,patchSha256,changedPaths} = input.candidate;
  const {treeSha256Before,treeSha256After,originalUnchanged} = input.freeze;
  return {schemaVersion:1,kind:'candidate-verification',candidate:{candidateSha,preTreeSha256,postTreeSha256,patchSha256,changedPaths},
    freeze:{treeSha256Before,treeSha256After,originalUnchanged},regression:input.regression,suite:input.suite,
    previouslyFailingNowPass:input.previouslyFailingNowPass,verdict:input.verdict,reasonCode:input.reasonCode};
}
export function buildVerificationEvidence(input: Facts, meta: Meta): VerificationEvidence {
  const facts = buildFacts(input);
  return {schemaVersion:1,facts,factsSha256:hash(JSON.stringify(facts)),meta};
}
const check = nullable(shape({checkId:id,checkSha256:isHash,exitCode:one(0,1),resultSha256:isHash,caseCount:count,
  passCount:count,cases:list(shape({id,pass:bool}))}));
const schema = shape({schemaVersion:one(1),facts:shape({schemaVersion:one(1),kind:one('candidate-verification'),
  candidate:shape({...binding,changedPaths:list(relativePath)}),
  freeze:shape({treeSha256Before:isHash,treeSha256After:nullable(isHash),originalUnchanged:nullable(bool)}),
  regression:check,suite:check,previouslyFailingNowPass:nullable(bool),verdict:one('pass','fail','blocked'),reasonCode:nullable(code)}),
  factsSha256:isHash,meta:shape({startedAt:date,endedAt:date,regressionDurationMs:nullable(count),suiteDurationMs:nullable(count),totalDurationMs:count})});
function consistent(f: Facts) {
  for (const c of [f.regression,f.suite]) {
    if (c && (!c.caseCount || c.caseCount > 32 || c.caseCount !== c.cases.length || new Set(c.cases.map(v=>v.id)).size !== c.caseCount
      || c.passCount !== c.cases.filter(v=>v.pass).length || (c.exitCode === 0) !== (c.passCount === c.caseCount))) return false;
  }
  if (f.suite && f.regression?.exitCode !== 0) return false;
  if (f.verdict === 'blocked') return f.reasonCode !== null;
  if (!f.freeze.originalUnchanged || f.freeze.treeSha256Before !== f.candidate.postTreeSha256
    || f.freeze.treeSha256After !== f.candidate.postTreeSha256) return false;
  if (f.verdict === 'pass') return f.reasonCode === null && f.suite?.exitCode === 0 && f.previouslyFailingNowPass;
  return f.reasonCode === 'SUITE_FAILED' ? f.suite?.exitCode === 1
    : f.reasonCode === 'REGRESSION_STILL_FAILING' && f.regression?.exitCode === 1;
}
export function parseVerificationEvidence(json: unknown, {expectedCandidateSha}: {expectedCandidateSha:string}) {
  let data: unknown;
  try { data = typeof json === 'string' ? JSON.parse(json) as unknown : json; }
  catch { invalid('EVIDENCE_INVALID'); }
  if (!schema(data)) invalid('EVIDENCE_INVALID');
  const record = data as VerificationEvidence;
  if (record.facts.candidate.candidateSha !== expectedCandidateSha) invalid('EVIDENCE_CANDIDATE_MISMATCH');
  if (!consistent(record.facts) || hash(JSON.stringify(record.facts)) !== record.factsSha256) invalid('EVIDENCE_INVALID');
  return record;
}
