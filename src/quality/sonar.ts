import { count, list, nullable, one } from '../verify/schema.ts';
import { candidate, commit, decode, record, text, type Status } from './schema.ts';

export type Subject = 'candidate'|'dawnops-source';
interface Gate {
  name:string;
  status:'OK'|'ERROR'|'NONE';
  conditions:{metric:string; status:'OK'|'ERROR'|'NO_VALUE'; actualValue:string|null; errorThreshold:string|null}[];
}
interface Result {
  tool:{name:string; version:string};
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
  detail:string|null;
  conditions:Gate['conditions'];
  gate:Gate|null;
  issues:Result['issues']|null;
}
function describe({tool,qualityGate:gate,issues}:Result) {
  const label = (value:string) => value.replace(/[\u2028\u2029]/gu,' ').slice(0,48);
  return `${label(tool.name)} ${label(tool.version)} · gate "${label(gate.name)}" ${gate.status}`
    + ` · bugs ${String(issues.bugs)} · vulnerabilities ${String(issues.vulnerabilities)}`
    + ` · code smells ${String(issues.codeSmells)} · hotspots ${String(issues.securityHotspots)}`;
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
      analyzedSha:null,detail:null,conditions:[],gate:null,issues:null};
  }
  const result = value as Result;
  const {analyzedSha,qualityGate:gate,issues,ceTaskStatus} = result;
  const failures = gate.conditions.filter(c=>c.status==='ERROR').slice(0,10)
    .map(({metric,status,actualValue,errorThreshold})=>({metric,status,actualValue,errorThreshold}));
  function signal(status:Status,reasonCode:string|null):SonarSignal {
    const detail = status==='UNAVAILABLE' ? null : describe(result);
    const conditions = status==='UNAVAILABLE' ? [] : failures;
    return {subject,status,reasonCode,analyzedSha,detail,conditions,gate,issues};
  }
  if (analyzedSha !== expectedSha) return signal('UNAVAILABLE','STALE_ANALYSIS');
  if (ceTaskStatus !== 'SUCCESS') return signal('UNAVAILABLE','ANALYSIS_INCOMPLETE');
  if (gate.status === 'NONE') return signal('UNAVAILABLE','NO_QUALITY_GATE');
  if (gate.status === 'ERROR' || failures.length) return signal('FAIL','QUALITY_GATE_ERROR');
  return signal('PASS',null);
}
