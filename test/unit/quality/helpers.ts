import { readFileSync } from 'node:fs';
import { parseMorningSummary } from '../../../src/summary/morning.ts';
import { parseSonarResult } from '../../../src/quality/sonar.ts';
import { parseVortexResult } from '../../../src/quality/vortex.ts';

export const runDir = 'evidence/m4/canonical-run';
export const summary = parseMorningSummary(readFileSync(runDir+'/morning-summary.json','utf8'));
export const sha = summary.candidate?.candidateSha ?? '';
export const source = 'a'.repeat(40);
export function synthetic(subject:'candidate'|'dawnops-source' = 'candidate') {
  return {schemaVersion:1,tool:{name:'synthetic-test',version:'test',mode:'cloud'},subject,
    projectKey:'test',analyzedSha:subject==='candidate'?sha:source,analysisId:'test',analyzedAt:summary.startedAt,
    ceTaskStatus:'SUCCESS',qualityGate:{name:'test',status:'OK',conditions:[]},
    issues:{bugs:0,vulnerabilities:0,codeSmells:0,securityHotspots:0},measures:{ncloc:1}};
}
export function inputs() {
  const sonar = (['candidate','dawnops-source'] as const).map(subject=>{
    const result = synthetic(subject);
    return parseSonarResult(result,{subject,expectedSha:result.analyzedSha});
  });
  return {summary:structuredClone(summary),sonar,vortex:parseVortexResult(null)};
}
