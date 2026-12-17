import { count, list, nullable, one } from '../verify/schema.ts';
import { candidate, commit, decode, record, text, type Status } from './schema.ts';

export type Subject = 'candidate'|'dawnops-source';
interface Gate {
  name:string;
  status:'OK'|'ERROR'|'NONE';
  conditions:{metric:string; status:'OK'|'ERROR'|'NO_VALUE'; actualValue:string|null; errorThreshold:string|null}[];
}
interface Result {
  analyzedSha:string;
  ceTaskStatus:string;
  qualityGate:Gate;
  issues:{bugs:number; vulnerabilities:number; codeSmells:number; securityHotspots:number};
}
export interface SonarSignal {
  subject:Subject;
  status:Status;
  reasonCode:string|null;
  analyzedSha:string|null;
  gate:Gate|null;
  issues:Result['issues']|null;
}
function utc(v:unknown) {
  return typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(v)
    && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,19) === v.slice(0,19);
}
const condition = record({metric:text,status:one('OK','ERROR','NO_VALUE'),actualValue:nullable(text),errorThreshold:nullable(text)});
function schema(subject:Subject) {
  return record({schemaVersion:one(1),tool:record({name:text,version:text,mode:one('local-community','cloud')}),
    subject:one(subject),projectKey:text,analyzedSha:subject==='candidate'?candidate:commit,analysisId:text,analyzedAt:utc,
    ceTaskStatus:one('SUCCESS','FAILED','CANCELED','PENDING','IN_PROGRESS'),
    qualityGate:record({name:text,status:one('OK','ERROR','NONE'),conditions:list(condition)}),
    issues:record({bugs:count,vulnerabilities:count,codeSmells:count,securityHotspots:count}),measures:record({ncloc:count})});
}
export function parseSonarResult(json:unknown, {expectedSha,subject}:{expectedSha:string;subject:Subject}):SonarSignal {
  const value = decode(json);
  if (!schema(subject)(value)) {
    return {subject,status:'UNAVAILABLE',reasonCode:json == null?'SONAR_NOT_RUN':'SONAR_RESULT_INVALID',
      analyzedSha:null,gate:null,issues:null};
  }
  const {analyzedSha,qualityGate:gate,issues,ceTaskStatus} = value as Result;
  const signal = (status:Status,reasonCode:string|null):SonarSignal => ({subject,status,reasonCode,analyzedSha,gate,issues});
  if (analyzedSha !== expectedSha) return signal('UNAVAILABLE','STALE_ANALYSIS');
  if (ceTaskStatus !== 'SUCCESS') return signal('UNAVAILABLE','ANALYSIS_INCOMPLETE');
  if (gate.status === 'NONE') return signal('UNAVAILABLE','NO_QUALITY_GATE');
  if (gate.status === 'ERROR') return signal('FAIL','QUALITY_GATE_ERROR');
  return signal('PASS',null);
}
