import type { ReportData } from './data.ts';
import { style } from './style.ts';

export function escapeHtml(value:unknown) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#39;').replaceAll('`','&#96;').replace(/:(?=\/\/)/g,'&#58;');
}
const e = escapeHtml;
export const cents = (n:number) => '$'+(n/100).toFixed(2);
export const seconds = (ms:number) => (ms/1000).toFixed(1)+' s';
export const shortDigest = (value:string) => value.slice(0,12);
const yes = (value:boolean|null|undefined) => value==null?'unknown':value?'yes':'no';
function badge(label:string) {
  const tone = ['PASS','READY FOR REVIEW'].includes(label)?'good':['FAIL','BLOCKED'].includes(label)?'bad':'warn';
  return `<strong class="${tone}">${e(label)}</strong>`;
}
function incident({incident:i}:ReportData) {
  const p = i.primaryCase;
  const identity = `<code>${e(i.checkId)} · ${e(i.fixture)}</code>`;
  const rows = i.failingCases.map(({id,expected,observed})=>`<tr><th scope="row">${e(id)}</th>
    <td>${e(expected.totalCents)}</td><td>${e(observed.totalCents)}</td></tr>`).join('');
  return `<section class="wide"><h2>Incident</h2>${identity}
    ${p?`<h3>Expected ${e(p.expected.totalCents)} / Observed ${e(p.observed.totalCents)} cents</h3>
    <p>${e(cents(p.expected.totalCents))} expected · ${e(cents(p.observed.totalCents))} observed</p>`:''}
    <table><thead><tr><th>Failing case</th><th>Expected (¢)</th><th>Observed (¢)</th></tr></thead><tbody>${rows}</tbody></table></section>
    <section><h2>Investigation</h2><h3>${p?'Regression reproduced deterministically':'No failing cases recorded'}</h3>${identity}</section>`;
}
function repairSize(r:ReportData['repair'], changed:boolean) {
  const files = r.changedPaths.length;
  const lines = r.changes.reduce((sum,c)=>sum+Math.max(c.addedLines,c.removedLines),0);
  const fileCount = `${String(files)} file${files===1?'':'s'}`;
  const lineCount = r.changes.length===files ? `${String(lines)} line${lines===1?'':'s'}` : 'unknown';
  return `${fileCount}${changed?' changed':''} · ${lineCount}`;
}
function repair({repair:r,quality:q}:ReportData) {
  const w = r.worker;
  const changes = r.changes.map(c=>`<li><code>${e(c.path)}</code> +${e(c.addedLines)}/-${e(c.removedLines)}</li>`).join('');
  return `<section><h2>Repair</h2><h3>Tirion · ${e(repairSize(r,true))}</h3><ul>${changes}</ul>
    <p>Omega: ${e(w?.omegaStatus ?? 'unknown')}<br>Tirion: ${e(w?.tirionOutcome ?? 'unknown')} / ${e(w?.tirionExitClassification ?? 'unknown')}
    <br>Watchdog fired: ${yes(w?.watchdogFired)}</p>
    <h3>Patch policy ${badge(q.signals.patchPolicy.status)}</h3>${e(r.policyViolationCodes.join(', '))}</section>`;
}
function verification({verification:v}:ReportData) {
  function result(name:string,check:typeof v.suite) {
    if (!check) return `<p>${e(name)} ${badge('UNAVAILABLE')}</p>`;
    return `<p>${e(name)} ${e(check.passCount)}/${e(check.caseCount)} ${badge(check.pass?'PASS':'FAIL')}<br>
      <code>${e(check.checkId)} · ${e(shortDigest(check.checkSha256))}</code></p>`;
  }
  return `<section><h2>Independent verification</h2>${result('Regression check',v.regression)}${result('Full suite',v.suite)}
    <p>Previously failing cases now pass: ${yes(v.previouslyFailingNowPass)}</p></section>`;
}
const reasons = new Map([
  ['VORTEX_NOT_RUN','not run (optional signal)'],
  ['STALE_ANALYSIS','analysis is for a different SHA'],
  ['SONAR_NOT_RUN','analysis not run'],
  ['ANALYSIS_INCOMPLETE','analysis did not complete'],
  ['NO_QUALITY_GATE','no quality gate available'],
  ['SONAR_RESULT_INVALID','invalid Sonar result']
]);
function reason(code:string|null) {
  if (!code) return 'No reason supplied';
  const phrase = reasons.get(code);
  return e(phrase ? `${phrase} (${code})` : code);
}
function quality({quality:q}:ReportData) {
  const rows = (['sonarCandidate','sonarSource','vortex'] as const).map(key=>{
    const s = q.signals[key];
    const metrics = 'conditions' in s ? s.conditions.map(c=>c.metric) : [];
    const revision = s.analyzedSha ? shortDigest(s.analyzedSha) : 'unknown';
    return `<li>${e(q.labels[key])} ${badge(s.status)}
      ${s.detail?`<br>${e(s.detail)}`:''}
      ${s.status==='PASS'?'':`<br>${reason(s.reasonCode)}`}
      ${metrics.length?`<br>Failing metrics: ${e(metrics.join(', '))}`:''}
      <br><code>analyzed ${e(revision)}</code></li>`;
  });
  return `<section><h2>Quality</h2><ul>${rows.join('\n')}</ul><p>Optional unavailable: ${e(q.optionalUnavailable.join(', ') || 'none')}</p>
    <p>Blocked by: ${e(q.blockedBy.join(', ') || 'none')}</p></section>`;
}
function safety(d:ReportData) {
  return `<section><h2>Safety checklist</h2><ul>
    <li>Candidate unchanged during verification: ${yes(d.verification.candidateUnchanged)}</li>
    <li>Exact candidate verified: ${yes(d.quality.signals.candidateVerified.status==='PASS')}</li>
    <li>Human approval required: ${yes(d.review.approvalRequired)}</li>
    <li>Decision: ${d.review.approvalRequired?'not approved':'approved'} · ${e(d.review.status)}</li></ul></section>`;
}
function history(d:ReportData) {
  const rows = d.timeline.map(t=>`<li><code>+${e(seconds(t.offsetMs))}</code> ${e(t.label)} <time>${e(t.timestamp)}</time></li>`);
  const lines = (d.repair.diff ?? 'Diff unavailable').split('\n').map(line=>{
    const meta = ['--- ','+++ ','@@ '].some(prefix=>line.startsWith(prefix));
    const tone = meta?'meta':line.startsWith('+')?'add':line.startsWith('-')?'remove':'context';
    return `<span class="${tone}">${e(line)}</span>`;
  });
  return `<section class="wide"><h2>Timeline</h2><ol>${rows.join('')}</ol></section>
    <section class="full"><h2>Exact diff</h2><pre>${lines.join('\n')}</pre></section>`;
}
function decision({review:r,digests}:ReportData) {
  const hashes = Object.entries(digests).map(([key,value])=>`<dt>${e(key)}</dt><dd><code>${e(value)}</code></dd>`);
  return `<section class="full"><h2>Decision</h2><button disabled>Approve</button> <button disabled>Reject</button>
    <p>Candidate SHA: <code>${e(r.candidateSha)}</code><br>Evidence digest: <code>${e(r.evidenceDigest)}</code></p>
    ${e(r.approvalRule)}. The candidate is re-frozen immediately before approval.</section></main>
    <footer><dl>${hashes.join('')}</dl>DawnOps Morning Report generator · Static report: no action is performed from this page</footer>`;
}
function glance({incident,verification:v,repair}:ReportData) {
  const primary = incident.primaryCase;
  const score = (check:typeof v.suite)=>check ? `${String(check.passCount)}/${String(check.caseCount)}` : 'unknown';
  const ms = v.detectedToVerifiedMs;
  const facts = [
    `Expected ${String(primary?.expected.totalCents ?? 'unknown')} · Observed ${String(primary?.observed.totalCents ?? 'unknown')} cents`,
    `Regression ${score(v.regression)} · Suite ${score(v.suite)}`,
    `Tirion ${repairSize(repair,false)}`,
    `Detected → verified ${ms==null?'unknown':seconds(ms)}`
  ];
  return `<div class="glance"><h2>At a glance</h2>${facts.map(f=>`<span>${e(f)}</span>`).join('')}</div>`;
}
export function renderMorningReport(data:ReportData):string {
  const blocked = data.quality.overall==='BLOCKED';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>DawnOps · Night Shift Report</title><style>${style}</style></head>
<body><header><b>DAWNOPS</b> Night Shift Report <code>${e(data.run.runId)}</code> Based on events through ${e(data.run.lastEventAt)}</header>
<main><p class="full headline">${e(data.shift.headline)}</p>
<section class="full banner${blocked?' blocked':''}"><h1>${e(data.shift.status)}</h1>${badge(data.quality.labels.overall)}
${blocked?`<p>Blocked by: ${e(data.quality.blockedBy.join(', '))}</p>`:''}
${glance(data)}</section>
${incident(data)}${repair(data)}${verification(data)}${quality(data)}${safety(data)}${history(data)}${decision(data)}</body></html>`;
}
