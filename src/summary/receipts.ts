import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { candidateIdentity, computePatchSha256, type PolicyDecision, type Violation, type WorkerRecord } from '../repair/index.ts';
import { isHash, readReceipt, type Identity } from '../verify/freeze.ts';
import { bool, code, count, date, invalid, list, matches, nullable, one, relativePath, shape } from '../verify/schema.ts';

export function inconsistent(): never { invalid('SUMMARY_INCONSISTENT'); }
const token = nullable(matches(/^[\w.-]{1,128}$/));
const integer = nullable(Number.isSafeInteger);
const worker = shape({startedAt:date,deadline:date,endedAt:date,durationMs:count,omegaPid:nullable(count),
  outcome:one('exited','watchdog-killed','spawn-failed'),exitCode:integer,
  omega:nullable(shape({status:token,workerStatus:token,workerExitCode:integer,timedOut:nullable(bool)})),
  tirion:nullable(shape({outcome:token,exitClassification:token,sessionId:token,toolCalls:nullable(count)})),sweptProcesses:count});
const text = (v: unknown) => typeof v === 'string';
const violations = list(shape({code,path:text}));
const attemptSchema = shape({schemaVersion:one(1),attempt:count,outcome:one('ok','blocked','failed'),reasonCode:nullable(code),
  worker,violations,changedPaths:list(relativePath),changedLinesTotal:count,contractSha256:isHash});
const candidateSchema = shape({identity:shape({schemaVersion:one(1),preTreeSha256:isHash,postTreeSha256:isHash,
  patchSha256:isHash,changedPaths:list(relativePath),candidateSha:isHash}),
  policy:shape({accepted:one(true),violations,changes:list(shape({path:relativePath,op:one('modified'),beforeSha256:isHash,
    afterSha256:isHash,addedLines:count,removedLines:count})),diff:text}),worker,smoke:one('clean'),nonAuthoritativeSmoke:one(true),contractSha256:isHash});
interface Attempt {
  attempt:number;
  outcome:string;
  reasonCode:string|null;
  worker:WorkerRecord;
  violations:Violation[];
  changedPaths:string[];
  changedLinesTotal:number;
  contractSha256:string;
}
interface Candidate {identity:Identity; policy:PolicyDecision; worker:WorkerRecord; contractSha256:string}
export async function receipts(dir:string, attempt:number, sha:string|null) {
  const raw = await readReceipt(join(dir,'attempt.json'));
  if (!attemptSchema(raw)) inconsistent();
  const record = raw as Attempt;
  if (record.attempt !== attempt || (record.outcome === 'ok') !== (sha !== null)
    || (record.reasonCode === null) !== (sha !== null)) inconsistent();
  if (!sha) return {record,candidate:null};
  const data = await readReceipt(join(dir,'candidate.json'));
  if (!candidateSchema(data)) inconsistent();
  const candidate = data as Candidate;
  const {identity,policy} = candidate;
  const paths = policy.changes.map(c=>c.path);
  if (!isDeepStrictEqual(candidateIdentity(identity),identity) || identity.candidateSha !== sha
    || !isDeepStrictEqual(candidate.worker,record.worker) || record.contractSha256 !== candidate.contractSha256
    || record.violations.length || policy.violations.length || !paths.length || !isDeepStrictEqual(paths,identity.changedPaths)
    || !isDeepStrictEqual(paths,record.changedPaths) || computePatchSha256(policy.changes) !== identity.patchSha256
    || policy.changes.reduce((sum,c)=>sum+c.addedLines+c.removedLines,0) !== record.changedLinesTotal) inconsistent();
  return {record,candidate};
}
