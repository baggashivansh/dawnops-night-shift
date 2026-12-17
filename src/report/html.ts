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
function repair({repair:r,quality:q}:ReportData) {
  const w = r.worker;
  const changes = r.changes.map(c=>`<li><code>${e(c.path)}</code> +${e(c.addedLines)}/-${e(c.removedLines)}</li>`).join('');
  return `<section><h2>Repair</h2><h3>Tirion · ${e(r.changedPaths.length)} files changed</h3><ul>${changes}</ul>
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
function quality({quality:q}:ReportData) {
  const rows = (['sonarCandidate','sonarSource','vortex'] as const).map(key=>{
    const s = q.signals[key];
    return `<li>${e(q.labels[key])} ${badge(s.status)} ${s.status==='PASS'?'':e(s.reasonCode ?? 'No reason supplied')}</li>`;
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
    const tone = line.startsWith('+')?'add':line.startsWith('-')?'remove':'context';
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
export function renderMorningReport(data:ReportData):string {
  const ms = data.verification.detectedToVerifiedMs;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>DawnOps · Night Shift Report</title><style>${style}</style></head>
<body><header><b>DAWNOPS</b> Night Shift Report <code>${e(data.run.runId)}</code> Based on events through ${e(data.run.lastEventAt)}</header>
<main><p class="full">${e(data.shift.headline)}</p>
<section class="full banner"><h1>${e(data.shift.status)}</h1>${badge(data.quality.labels.overall)}
<p>${ms===null?'Verification timing unavailable':'Detected to verified in '+e(seconds(ms))}</p></section>
${incident(data)}${repair(data)}${verification(data)}${quality(data)}${safety(data)}${history(data)}${decision(data)}</body></html>`;
}
