import type { MorningSummary } from '../summary/morning.ts';
import { hash } from '../verify/checks.ts';
import { invalid, list, nullable, one, shape } from '../verify/schema.ts';
import { candidate, commit, revision, status, text, type Status } from './schema.ts';
import type { SonarSignal, Subject } from './sonar.ts';
import { parseVortexResult, type VortexSignal } from './vortex.ts';

export interface Sig {status:Status; reasonCode:string|null; analyzedSha?:string|null}
const required = ['candidateVerified','trustedChecks','patchPolicy','sonarCandidate','sonarSource'];
const names = [...required,'vortex'];
interface Policy {requiredSignals:readonly string[]; optionalSignals:readonly string[]}
interface Input {summary:MorningSummary; sonar:readonly SonarSignal[]; vortex:VortexSignal; policy?:Policy}
function policyFor(policy:Policy = {requiredSignals:required,optionalSignals:['vortex']}) {
  const {requiredSignals,optionalSignals} = policy;
  const all = [...requiredSignals,...optionalSignals];
  if (all.length !== names.length || !names.every(name=>all.includes(name))) invalid('INVALID_POLICY');
  return {requiredSignals:[...requiredSignals],optionalSignals:[...optionalSignals]};
}
function local(summary:MorningSummary) {
  const {verification:v,patch,candidate} = summary;
  const check = (pass:boolean,reason:string):Sig => pass ? {status:'PASS',reasonCode:null} : {status:'FAIL',reasonCode:reason};
  return {
    candidateVerified:check(v.verdict==='pass' && !!candidate && v.previouslyFailingNowPass===true,'NOT_VERIFIED'),
    trustedChecks:check(v.regression?.pass===true && v.suite?.pass===true,'CHECKS_NOT_PASSED'),
    patchPolicy:check(patch?.policyAccepted===true && !patch.policyViolationCodes.length,'PATCH_POLICY_FAILED')
  };
}
function project(signal:Sig) {
  return {status:signal.status,reasonCode:signal.reasonCode,analyzedSha:signal.analyzedSha ?? null};
}
function sonarFor(results:readonly SonarSignal[],subject:Subject,expected?:string|null) {
  const matches = results.filter(s=>s.subject===subject);
  const s = matches[0];
  const unavailable = (reasonCode:string)=>project({status:'UNAVAILABLE',reasonCode,analyzedSha:s?.analyzedSha ?? null});
  if (!s) return unavailable('SONAR_NOT_RUN');
  if (matches.length !== 1 || !status(s.status)) return unavailable('SONAR_RESULT_INVALID');
  if (s.analyzedSha && expected !== undefined && s.analyzedSha !== expected) return unavailable('STALE_ANALYSIS');
  if (s.status==='PASS' && (!s.analyzedSha || s.gate?.status !== 'OK')) return unavailable('SONAR_RESULT_INVALID');
  return project(s);
}
type External = Record<'sonarCandidate'|'sonarSource'|'vortex',ReturnType<typeof project>>;
function assemble(summary:MorningSummary, external:External, policy:ReturnType<typeof policyFor>) {
  const signals = {...local(summary),...external};
  const keys = Object.keys(signals) as (keyof typeof signals)[];
  const blockedBy = keys.filter(k=>signals[k].status==='FAIL' || (policy.requiredSignals.includes(k) && signals[k].status!=='PASS'));
  const optionalUnavailable = keys.filter(k=>policy.optionalSignals.includes(k) && signals[k].status==='UNAVAILABLE');
  const overall = blockedBy.length ? 'BLOCKED' as const : 'READY_FOR_REVIEW' as const;
  const fields = {schemaVersion:1 as const,overall,policy,signals,blockedBy,optionalUnavailable,candidateSha:summary.candidate?.candidateSha ?? null};
  return {...fields,qualityGateSha256:hash(JSON.stringify(fields))};
}
export function buildQualityGate({summary,sonar,vortex,policy}:Input) {
  return assemble(summary,{
    sonarCandidate:sonarFor(sonar,'candidate',summary.candidate?.candidateSha ?? null),
    sonarSource:sonarFor(sonar,'dawnops-source'),vortex:project(parseVortexResult(vortex))
  },policyFor(policy));
}
export type QualityGate = ReturnType<typeof buildQualityGate>;
const base = {status,reasonCode:nullable(text)};
const internal = shape(base);
const external = shape({...base,analyzedSha:nullable(revision)});
const strings = list(text);
const schema = shape({schemaVersion:one(1),overall:one('BLOCKED','READY_FOR_REVIEW'),
  policy:shape({requiredSignals:strings,optionalSignals:strings}),
  signals:shape({candidateVerified:internal,trustedChecks:internal,patchPolicy:internal,
    sonarCandidate:external,sonarSource:external,vortex:external}),blockedBy:strings,optionalUnavailable:strings,
  candidateSha:nullable(candidate),qualityGateSha256:candidate});
export function validateQualityGate(value:unknown,summary:MorningSummary) {
  if (!schema(value)) invalid('REPORT_INCONSISTENT');
  const gate = value as QualityGate;
  const {sonarCandidate,sonarSource,vortex} = gate.signals;
  if ((sonarCandidate.status==='PASS' && (!sonarCandidate.analyzedSha || sonarCandidate.analyzedSha!==summary.candidate?.candidateSha))
    || (sonarSource.status==='PASS' && !commit(sonarSource.analyzedSha))
    || (vortex.status==='PASS' && !vortex.analyzedSha)) invalid('REPORT_INCONSISTENT');
  const rebuilt = assemble(summary,{sonarCandidate,sonarSource,vortex},policyFor(gate.policy));
  if (JSON.stringify(value)!==JSON.stringify(rebuilt)) invalid('REPORT_INCONSISTENT');
  return rebuilt;
}
