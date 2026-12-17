import { escapeHtml, seconds } from '../report/html.ts';
import { invalid } from '../verify/schema.ts';
import type { ControlData } from './data.ts';
import { style } from './style.ts';

export type Mode = { kind: 'static' } | {
  kind: 'live';
  csrfToken: string;
  notice?: { kind: 'ok' | 'error'; code: string };
};
export interface Links { report: string; reportData?: string }

function e(value: unknown) {
  return escapeHtml(value).replaceAll('=', '&#61;').replace(/javascript:/gi, match => match.slice(0, -1) + '&#58;');
}

function href(path: string) {
  if (typeof path !== 'string' || !/^[\w./-]{1,100}$/.test(path) || path.startsWith('//')) invalid('CONTROL_DATA_INVALID');
  return e(path);
}

function tone(state: string) {
  if (['pass','done','PASS','UNCHANGED','APPROVED','HUMAN-APPROVED','REAL NIGHT WATCH'].includes(state)) return 'good';
  if (['fail','blocked','FAIL','BLOCKED','REJECTED','CHANGED'].includes(state)) return 'bad';
  if (['pending','UNAVAILABLE','DETERMINISTIC REPLAY'].includes(state)) return 'cool';
  return 'warn';
}

function badge(status: string) {
  return `<strong class="badge ${tone(status)}">${e(status)}</strong>`;
}

function banner({ shift, product, review, timing, trust, incident, provenance }: ControlData) {
  const score = (key: string) => e(trust.checks.find(row => row.key === key)?.value.replaceAll(' ', '') ?? 'unknown');
  const duration = timing.detectedToVerifiedMs;
  return `<header><b>DAWNOPS</b> ${e(product.title)} <code>${e(shift.runId)}</code>
    ${badge(provenance.kind)} <time>${e(shift.lastEventAt)}</time></header>
    <section class="banner ${tone(shift.status)}">
    <h1>NIGHT SHIFT · ${e(shift.status)}</h1>
    <div class="headline">Your engineering team went home. DawnOps didn't.</div>
    ${shift.blockedBy.length ? `<p>Blocked by ${e(shift.blockedBy.join(', '))}</p>` : ''}
    <div class="strip"><span>Expected ${e(incident.expectedCents ?? 'unknown')} · Observed ${e(incident.observedCents ?? 'unknown')}</span>
    <span>${e(review.patchSummary)}</span><span>Regression ${score('regression')} · Suite ${score('suite')}</span>
    <span>Detected → verified ${e(duration === null ? 'unknown' : seconds(duration))}</span></div>
    <small>${e(provenance.detail)}</small></section>`;
}

function incidentPanel({ incident, lifecycle }: ControlData) {
  const cases = incident.failingCases.map(item => `<li>${e(item.id)}
    <code>${e(item.expected.totalCents)} → ${e(item.observed.totalCents)}</code></li>`).join('');
  const steps = lifecycle.map(step => {
    const time = step.offsetMs === null ? '—' : '+' + String(step.offsetMs) + ' ms';
    const active = step.state === 'current' ? ' active' : '';
    return `<li class="${tone(step.state)}${active}"><b>${e(step.label)}</b>
      <span>${e(step.state)}</span><small>${e(time)}</small></li>`;
  }).join('');
  return `<div class="overview"><section><h2>Incident · cents</h2><h3>${e(incident.title)}</h3>
    <ul>${cases}</ul></section><section><h2>Lifecycle</h2><ol>${steps}</ol></section></div>`;
}

function trustPanel({ trust }: ControlData) {
  const rows = trust.checks.map(row => {
    const value = row.value === row.status ? '' : `<b>${e(row.value)}</b>`;
    return `<div class="check"><div>${e(row.label)}</div>${badge(row.status)}<div>${value} <small>${e(row.detail)}</small></div></div>`;
  }).join('\n');
  return `<section class="trust"><h2>AI PATCH TRUST MODEL</h2>
    <div class="line"><h3>${e(trust.patchLabel)}</h3>${badge(trust.trustLabel)}</div>
    <div>${rows}</div></section><p>Machine checks never promote a patch to trusted; only a human decision does.</p>`;
}

function negativePanel({ negativeExample: item }: ControlData) {
  const rows = item.otherControls.map(row => `<tr><th>${e(row.label)}</th><td>${e(row.outcome)}</td>
    <td>${e(row.reasonCode ?? '—')}</td><td>${e(row.regression ?? '—')}</td><td>${e(row.suite ?? '—')}</td></tr>`).join('');
  return `<section><div class="line"><h2>${e(item.label)}</h2><small class="badge cool">not the canonical run</small></div>
    <p>${e(item.explanation)}</p><div class="line">Regression check ${e(item.regression.value)} ${badge(item.regression.status)}
    Independent suite ${e(item.suite.value)} ${badge(item.suite.status)}
    <h3 class="bad">${e(item.verdict)}</h3><code>${e(item.reasonCode)}</code></div>
    <h3>${e(item.lesson)}</h3><small>Candidate ${e(item.candidateShaShort)} · Evidence ${e(item.evidenceDigestShort)}</small>
    <details><summary>Other controls</summary><table><thead><tr><th>Control</th><th>Outcome</th><th>Reason</th>
    <th>Regression</th><th>Suite</th></tr></thead><tbody>${rows}</tbody></table></details></section>`;
}

function diffLine(line: string) {
  let kind = 'meta';
  if (line.startsWith('+') && !line.startsWith('+++ ')) kind = 'good';
  if (line.startsWith('-') && !line.startsWith('--- ')) kind = 'bad';
  return `<span class="${kind}">${e(line)}</span>`;
}

function artifacts({ repair }: ControlData, links: Links) {
  const json = links.reportData === undefined ? '' : `<a href="${href(links.reportData)}">Report data</a>`;
  return `<section><h2>Repair · ${e(repair.summary)}</h2><code>${e(repair.changedPaths.join(', '))}</code>
    <pre>${repair.diff?.split('\n').map(diffLine).join('\n') ?? 'Diff unavailable'}</pre></section>
    <section class="line"><a href="${href(links.report)}">View Morning Report</a>${json}
    <small>Inspect the incident timeline, patch and verification evidence.</small></section>`;
}

function table(entries: string[][]) {
  const rows = entries.map(([name, value]) => `<tr><th>${e(name)}</th><td><code>${e(value)}</code></td></tr>`);
  return `<table><tbody>${rows.join('')}</tbody></table>`;
}

function decisionPanel({ review }: ControlData, mode: Mode) {
  const notice = mode.kind === 'live' ? mode.notice : undefined;
  const binding = table([
    ['Candidate identity', review.candidateSha],
    ['Evidence digest', review.evidenceDigest],
    ['Verification status', review.verificationStatus],
    ['Quality status', review.qualityOverall],
    ['Changed files', review.changedPaths.join(', ')],
    ['Patch summary', review.patchSummary]
  ]);
  return `<section><h2>Human decision</h2>${binding}<p>${e(review.statement)}</p>
    ${notice ? `<p role="status" class="${notice.kind === 'ok' ? 'good' : 'bad'}">${e(notice.code)}</p>` : ''}
    ${review.blockedReason ? `<p>${e(review.blockedReason)}</p>` : ''}${actions(review, mode)}</section>`;
}

export function renderControlCenter(data: ControlData, mode: Mode, links: Links) {
  const action = mode.kind === 'live' ? 'self' : 'none';
  const policy = `default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action '${action}'`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="${policy}">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>DAWNOPS · ${e(data.product.title)}</title><style>${style}</style></head>
    <body>${banner(data)}<main>${incidentPanel(data)}${trustPanel(data)}${negativePanel(data)}
    ${artifacts(data, links)}${decisionPanel(data, mode)}</main>
    <footer>${table(Object.entries(data.digests))}
    Generated deterministically from recorded evidence. No LLM is used for any fact on this page.</footer></body></html>`;
}

function actions(review: ControlData['review'], mode: Mode) {
  if (review.status === 'approved' || review.status === 'rejected') return badge(review.status.toUpperCase());
  if (mode.kind === 'static') {
    return `<p>Read-only view. Approval is available only in the local live Control Center (dawnops serve).</p>
      <button disabled>APPROVE VERIFIED PATCH</button> <button disabled>REJECT</button>`;
  }
  const hidden = `<input type="hidden" name="token" value="${e(mode.csrfToken)}">
    <input type="hidden" name="candidateSha" value="${e(review.candidateSha)}">
    <input type="hidden" name="evidenceDigest" value="${e(review.evidenceDigest)}">`;
  return `<div class="line"><form method="post" action="/approve">${hidden}
    <button type="submit"${review.approvable ? '' : ' disabled'}>APPROVE VERIFIED PATCH</button></form>
    <form method="post" action="/reject">${hidden}<button type="submit">REJECT</button></form></div>`;
}
