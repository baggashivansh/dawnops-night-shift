import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { temp } from '../workflow/helpers.ts';
import { inputs, runDir, sha, summary, synthetic } from '../quality/helpers.ts';
import { parseSonarResult } from '../../../src/quality/sonar.ts';
import { hash } from '../../../src/verify/checks.ts';
import { buildQualityGate } from '../../../src/quality/gate.ts';
import { parseVerificationEvidence } from '../../../src/verify/evidence.ts';
import { buildReportData, type ReportEvent } from '../../../src/report/data.ts';
import { renderMorningReport, cents, seconds, shortDigest } from '../../../src/report/html.ts';
import { generateReport } from '../../../src/report/generate.ts';

function canonical() {
  const read = (name:string)=>readFileSync(join(runDir,name+'.json'),'utf8');
  const verification = parseVerificationEvidence(read('verification'),{expectedCandidateSha:sha});
  const {eventSequence:events} = JSON.parse(read('run-summary')) as {eventSequence:ReportEvent[]};
  const {policy} = JSON.parse(read('attempt-1/candidate')) as {policy:{diff:string}};
  return {summary,quality:buildQualityGate(inputs()),verification,events,diff:policy.diff};
}
await test('canonical report with synthetic test Sonar signals',()=>{
  const data = buildReportData(canonical());
  const html = renderMorningReport(data);
  assert.equal(html,renderMorningReport(buildReportData(canonical())));
  const {reportDataSha256,...digests} = data.digests;
  assert.equal(hash(JSON.stringify({...data,digests})),reportDataSha256);
  assert.doesNotMatch(html,/Vortex\s*<strong[^>]*>PASS/);
  assert.equal(html.match(/<button disabled>/g)?.length,2);
  for (const text of ['9720','9800','4/4','16/16','AWAITING REVIEW','Tirion','Human approval',sha,data.review.evidenceDigest]) assert.ok(html.includes(text),text);
  assert.match(html,/Vortex[^\n]*?UNAVAILABLE/);
  assert.equal(data.verification.detectedToVerifiedMs,Date.parse(summary.lastEventAt)-Date.parse(data.timeline[2]?.timestamp ?? ''));
});
await test('banner facts, repair grammar, revisions and neutral diff metadata',()=>{
  const data = buildReportData(canonical());
  const html = renderMorningReport(data);
  const banner = html.split('</section>')[0] ?? '';
  for (const fact of ['Expected 9720 · Observed 9800','Regression 4/4 · Suite 16/16',
    'Tirion 1 file · 1 line','Detected → verified '+seconds(data.verification.detectedToVerifiedMs ?? -1)]) {
    assert.ok(banner.includes(fact),fact);
  }
  assert.ok(html.includes('Tirion · 1 file changed · 1 line'));
  assert.ok(html.includes('analyzed '+sha.slice(0,12)));
  assert.ok(html.includes('not run (optional signal) (VORTEX_NOT_RUN)'));
  for (const prefix of ['--- ','+++ ','@@ ']) assert.ok(html.includes('<span class="meta">'+prefix));
  data.incident.primaryCase = null;
  data.verification.detectedToVerifiedMs = null;
  const missing = renderMorningReport(data);
  assert.ok(missing.includes('Expected unknown · Observed unknown'));
  assert.ok(missing.includes('Detected → verified unknown'));
});
await test('Sonar ERROR names the blocker in the banner and failing metrics on the card',()=>{
  const input = inputs();
  const conditions = ['bugs','security_rating'].map(metric=>({metric,status:'ERROR',actualValue:'3',errorThreshold:'1'}));
  const qualityGate = {name:'test',status:'ERROR',conditions};
  input.sonar[0] = parseSonarResult({...synthetic(),qualityGate},{subject:'candidate',expectedSha:sha});
  const quality = buildQualityGate(input);
  const html = renderMorningReport(buildReportData({...canonical(),quality}));
  const banner = html.split('</section>')[0] ?? '';
  assert.ok(banner.includes('<strong class="bad">BLOCKED</strong>'));
  assert.ok(banner.includes('Blocked by: sonarCandidate'));
  assert.ok(html.includes('Failing metrics: bugs, security_rating'));
  assert.ok(html.includes('synthetic-test test · gate &quot;test&quot; ERROR'));
});
await test('cross-binding and event order',()=>{
  for (const change of ['sha','digest','sequence','timestamp','missing']) {
    const d = canonical();
    const first = d.events[0];
    assert.ok(first);
    if (change==='sha') d.quality.candidateSha = 'c'.repeat(64);
    if (change==='digest') d.verification.factsSha256 = 'c'.repeat(64);
    if (change==='sequence') first.sequence = 99;
    if (change==='timestamp') first.timestamp = summary.lastEventAt;
    if (change==='missing') d.events.pop();
    assert.throws(()=>buildReportData(d),{code:'REPORT_INCONSISTENT'});
  }
});
await test('hostile visible text never becomes markup; failure labels stay distinct',()=>{
  const d = buildReportData(canonical());
  const hostile = '<script>alert(1)</script>"><img src=x onerror=alert(1)></pre><script>&amp;`javascript:https://example.invalid';
  d.repair.diff = hostile;
  d.incident.checkId = hostile;
  d.run.runId = hostile;
  d.incident.fixture = hostile;
  d.repair.policyViolationCodes.push(hostile);
  for (const change of d.repair.changes) change.path = hostile;
  if (d.repair.worker) d.repair.worker.tirionOutcome = hostile;
  for (const entry of d.timeline) entry.label = hostile;
  for (const item of d.incident.failingCases) item.id = hostile;
  d.quality.signals.sonarCandidate = {
    status:'FAIL',reasonCode:hostile,analyzedSha:sha,detail:hostile,
    conditions:[{metric:hostile,status:'ERROR',actualValue:null,errorThreshold:null}]
  };
  d.quality.signals.vortex.reasonCode = hostile;
  d.quality.signals.vortex.detail = hostile;
  const html = renderMorningReport(d);
  assert.doesNotMatch(html,/<script|<[^>]*(?:onerror=|onload=|javascript:)|https?:\/\//i);
  assert.equal(html.match(/Content-Security-Policy/g)?.length,1);
  assert.match(html,/&lt;script&gt;/);
  assert.match(html,/&amp;amp;&#96;/);
  for (const label of ['PASS','FAIL','UNAVAILABLE']) assert.ok(html.includes('>'+label+'<'));
});
await test('atomic public outputs only after validation',async t=>{
  const dir = await temp(t);
  const opts = {runDir,qualityPath:join(dir,'gate'),outHtml:join(dir,'html'),outData:join(dir,'data')};
  const {quality} = canonical();
  await writeFile(opts.qualityPath,JSON.stringify({...quality,overall:'BLOCKED'}));
  await assert.rejects(generateReport(opts));
  assert.deepEqual(await readdir(dir),['gate']);
  await writeFile(opts.qualityPath,JSON.stringify(quality));
  await assert.rejects(generateReport({...opts,outData:dir}));
  assert.deepEqual(await readdir(dir),['gate']);
  await generateReport(opts);
  const data = buildReportData(canonical());
  assert.equal(await readFile(opts.outHtml,'utf8'),renderMorningReport(data));
  assert.deepEqual(JSON.parse(await readFile(opts.outData,'utf8')),data);
  for (const file of [opts.outHtml,opts.outData]) assert.equal((await stat(file)).mode & 0o777,0o644);
});
await test('formatters',()=>{
  assert.equal(cents(9720),'$97.20');
  assert.equal(seconds(19928),'19.9 s');
  assert.equal(shortDigest(sha),sha.slice(0,12));
});
