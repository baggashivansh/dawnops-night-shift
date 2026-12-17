import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, readdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { buildControlData } from '../../../src/control/data.ts';
import { generateControlCenter } from '../../../src/control/generate.ts';
import { renderControlCenter } from '../../../src/control/html.ts';
import { loadReportData } from '../../../src/report/generate.ts';
import { hash } from '../../../src/verify/checks.ts';
import { runDir } from '../quality/helpers.ts';

const options = {
  runDir,
  qualityPath: 'evidence/m5/quality-gate.json',
  negativeControlsPath: 'evidence/m4/negative-controls/m4-negative-controls.json'
};
const negativeControls: unknown = JSON.parse(readFileSync(options.negativeControlsPath, 'utf8'));
const canonical = await loadReportData(options);
const links = { report: 'morning-report.html' };
const live = { kind: 'live', csrfToken: 'test-token' } as const;
const build = (report = canonical) => buildControlData({ report, negativeControls });

await test('canonical control facts and deterministic static page', () => {
  const data = build();
  const render = () => renderControlCenter(data, { kind: 'static' }, links);
  const html = render();
  assert.equal(html, render());
  const { controlDataSha256, ...digests } = data.digests;
  assert.equal(hash(JSON.stringify({ ...data, digests })), controlDataSha256);
  for (const fact of ['AWAITING REVIEW', 'UNTRUSTED', 'AI-GENERATED PATCH', 'Expected 9720 · Observed 9800',
    '4 / 4', '16 / 16', '14 / 16', 'REJECTED', 'CONTROLLED NEGATIVE EXAMPLE', 'View Morning Report',
    'Tirion · 1 file · 1 line', '19.9 s', 'REAL NIGHT WATCH', "form-action 'none'", ...Object.values(data.digests)]) {
    assert.ok(html.includes(fact), fact);
  }
  assert.match(html, /Vortex[^\n]*UNAVAILABLE/);
  assert.doesNotMatch(html, /<form/);
  assert.deepEqual(data.lifecycle.map(step => step.state), ['done','done','done','pass','pass','pass','current']);
});

await test('analysis tool follows signal detail', () => {
  const report = structuredClone(canonical);
  const { sonarCandidate, sonarSource } = report.quality.signals;
  for (const signal of [sonarCandidate, sonarSource]) signal.detail = 'SonarQube Cloud · bugs 7';
  const html = renderControlCenter(build(report), live, links);
  assert.match(html, /SonarQube Cloud/);
  assert.match(html, /bugs 7/);
  assert.doesNotMatch(html, /Community Build/);
});

await test('live binding, gate block and final decisions', () => {
  const report = structuredClone(canonical);
  const render = () => renderControlCenter(build(report), live, links);
  const html = render();
  assert.equal(html.match(/<form/g)?.length, 2);
  for (const action of ['approve', 'reject']) assert.ok(html.includes(`method="post" action="/${action}"`));
  for (const value of [live.csrfToken, report.review.candidateSha, report.review.evidenceDigest]) {
    assert.equal(html.split(`value="${value}"`).length, 3);
  }
  assert.match(html, /form-action 'self'/);
  report.quality.overall = 'BLOCKED';
  report.quality.blockedBy = ['sonarSource'];
  assert.match(render(), /NIGHT SHIFT · BLOCKED[\s\S]*sonarSource[\s\S]*disabled>APPROVE VERIFIED PATCH/);
  report.quality.overall = 'READY_FOR_REVIEW';
  report.quality.blockedBy = [];
  for (const status of ['approved','rejected'] as const) {
    report.review.status = status;
    assert.doesNotMatch(render(), /<button|<form/);
    assert.ok(render().includes('NIGHT SHIFT · ' + status.toUpperCase()));
  }
});

await test('captured worker replay is disclosed', () => {
  const report = structuredClone(canonical);
  assert.ok(report.repair.worker);
  report.repair.worker.omegaStatus = 'replayed';
  const html = renderControlCenter(build(report), live, links);
  assert.match(html, /DETERMINISTIC REPLAY/);
  assert.match(html, /repair replayed from a captured real Tirion candidate/);
});

await test('hostile evidence and live inputs stay inert', () => {
  const bad = '<script>" onerror=javascript:https://invalid';
  const report = structuredClone(canonical);
  report.repair.diff = bad;
  report.incident.checkId = bad;
  report.quality.signals.sonarSource.detail = bad;
  report.quality.signals.vortex.reasonCode = bad;
  const data = build(report);
  for (const control of data.negativeExample.otherControls) control.label = bad;
  const html = renderControlCenter(data, { kind: 'live', csrfToken: bad, notice: { kind: 'error', code: bad } }, links);
  assert.doesNotMatch(html, /<script|onerror=|javascript:|https?:\/\//i);
  assert.ok(html.split('&lt;script&gt;').length > 8);
  assert.equal(html.match(/Content-Security-Policy/g)?.length, 1);
  for (const unsafe of [{ report: bad }, { ...links, reportData: '//invalid' }]) {
    assert.throws(() => renderControlCenter(data, live, unsafe), { code: 'CONTROL_DATA_INVALID' });
  }
});

await test('malformed negative controls fail closed', () => {
  for (const input of [null, {}, { results: [] }, { results: [{}] }]) {
    assert.throws(() => buildControlData({ report: canonical, negativeControls: input }), { code: 'CONTROL_DATA_INVALID' });
  }
});

await test('staged publication protects evidence and prior outputs', async t => {
  const root = await mkdtemp('test/unit/control/output-');
  t.after(() => rm(root, { recursive: true }));
  const generate = (outDir: string) => generateControlCenter({ ...options, outDir });
  await assert.rejects(generate(join(runDir, 'attempt-1')));
  const alias = join(root, 'alias');
  await symlink('.', alias);
  await assert.rejects(generate(alias));
  const json = join(root, 'control-data.json');
  await mkdir(json);
  await assert.rejects(generate(root));
  assert.deepEqual((await readdir(root)).sort(), ['alias', 'control-data.json']);
  await rm(json, { recursive: true });
  await generate(root);
  assert.deepEqual(JSON.parse(await readFile(json, 'utf8')), build());
  assert.equal(await readFile(join(root, 'control-center.html'), 'utf8'), renderControlCenter(build(), { kind: 'static' }, links));
});
