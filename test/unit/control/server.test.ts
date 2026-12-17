import assert from 'node:assert/strict';
import { appendFile, cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import { get, Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { startControlServer } from '../../../src/control/server.ts';
import { runDemo } from '../../../src/demo/pipeline.ts';
import { refreshArtifacts } from '../../../src/demo/refresh.ts';
import { FileLedger } from '../../../src/ledger/ledger.ts';
import { parseMorningSummary } from '../../../src/summary/morning.ts';

async function temporary(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'live-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function live(t: TestContext) {
  const repoRoot = await temporary(t);
  for (const path of ['fixtures/checkout-regression', 'evidence/m5/sonar', 'evidence/m4/negative-controls']) {
    await cp(path, join(repoRoot, path), { recursive: true });
  }
  const config = join(repoRoot, 'evidence/final/quality-inputs.json');
  await mkdir(join(repoRoot, 'evidence/final'));
  await writeFile(config, JSON.stringify({ schemaVersion: 1, sonarDir: 'evidence/m5/sonar', vortexPath: null,
    sourceSha: '3c7171836ab739fe2af9748d7edba5d2a9dada99' }));
  const demoDir = join(repoRoot, 'demo');
  const { runId, quality } = await runDemo({ repoRoot, outDir: demoDir, mode: 'replay' });
  assert.equal(quality, 'READY_FOR_REVIEW');
  const root = join(demoDir, 'state/ledger');
  const ledger = await FileLedger.open({ root });
  const state = async () => (await ledger.read(runId)).state;
  const verified = (await state()).verified;
  assert.ok(verified);
  const server = await startControlServer({ demoDir, repoRoot });
  t.after(() => server.close());
  const { url, port } = server;
  assert.equal(url, 'http://127.0.0.1:' + String(port));
  const page = async () => (await fetch(url)).text();
  const html = await page();
  const token = /name="token" value="([a-f0-9]{64})"/.exec(html)?.[1];
  assert.ok(token);
  const fields = { token, ...verified };
  const post = (path = '/approve', body = new URLSearchParams(fields), headers = {}) =>
    fetch(url + path, { method: 'POST', body, headers, redirect: 'manual' });
  const bytes = () => readFile(join(root, runId, 'events.jsonl'));
  return { html, page, fields, post, bytes, state, demoDir, repoRoot, runId, config, url, port };
}

async function notice(request: Promise<Response>, expected: string) {
  const response = await request;
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/?notice=' + expected);
}

void test('live replay binds both forms and refreshes approved artifacts', async t => {
  const { html, fields, post, state, page, demoDir } = await live(t);
  assert.match(html, /DETERMINISTIC REPLAY/);
  assert.doesNotMatch(html, /<script/i);
  for (const path of ['/approve', '/reject']) assert.ok(html.includes(`action="${path}"`));
  for (const value of Object.values(fields)) assert.equal(html.split(`value="${value}"`).length, 3);
  const responses = await Promise.all([post(), post()]);
  assert.deepEqual(responses.map(response => response.status), [303, 303]);
  assert.deepEqual(responses.map(response => response.headers.get('location')).sort(),
    ['/?notice=error:NOT_AWAITING_REVIEW', '/?notice=ok:APPROVED']);
  assert.equal((await state()).status, 'SUCCEEDED');
  const updated = await page();
  assert.match(updated, /HUMAN-APPROVED/);
  assert.doesNotMatch(updated, /<button/);
  const summary = parseMorningSummary(await readFile(join(demoDir, 'run/morning-summary.json'), 'utf8'));
  assert.deepEqual(summary.humanReview, { status: 'approved', approvedCandidateSha: fields.candidateSha });
});

void test('binding mismatches and changed candidate leave ledger intact', async t => {
  const { fields, bytes, post, demoDir, runId } = await live(t);
  const before = await bytes();
  for (const [key, code] of Object.entries({ candidateSha: 'CANDIDATE_MISMATCH', evidenceDigest: 'EVIDENCE_MISMATCH' })) {
    await notice(post('/approve', new URLSearchParams({ ...fields, [key]: 'a'.repeat(64) })), 'error:' + code);
    assert.deepEqual(await bytes(), before);
  }
  await appendFile(join(demoDir, 'state/work', runId, 'attempt-1/candidate/src/checkout.ts'), ' ');
  await notice(post(), 'error:CANDIDATE_CHANGED');
  assert.deepEqual(await bytes(), before);
});

void test('rejection is terminal', async t => {
  const { post, state } = await live(t);
  await notice(post('/reject'), 'ok:REJECTED');
  await notice(post(), 'error:NOT_AWAITING_REVIEW');
  assert.equal((await state()).status, 'REJECTED');
});

void test('current blocked gate prevents approval but allows rejection', async t => {
  const { config, demoDir, repoRoot, bytes, post } = await live(t);
  await rm(config);
  assert.equal((await refreshArtifacts({ repoRoot, outDir: demoDir })).quality, 'BLOCKED');
  const before = await bytes();
  await notice(post(), 'error:QUALITY_GATE_NOT_READY');
  assert.deepEqual(await bytes(), before);
  await notice(post('/reject'), 'ok:REJECTED');
});

void test('CSRF and malformed requests fail before ledger access', async t => {
  const { post, fields, bytes } = await live(t);
  const before = await bytes();
  const spy = t.mock.method(FileLedger, 'open');
  const body = new URLSearchParams(fields);
  for (const headers of [{ Origin: 'http://evil.invalid' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    assert.equal((await post('/approve', body, headers)).status, 403);
  }
  assert.equal((await post('/approve', body, { 'Content-Type': 'text/plain' })).status, 415);
  for (const [key, status] of [['extra', 400], ['token', 400], ['x'.repeat(2049), 413]] as const) {
    const invalid = new URLSearchParams(fields);
    invalid.append(key, 'x');
    assert.equal((await post('/approve', invalid)).status, status);
  }
  body.delete('token');
  assert.equal((await post('/approve', body)).status, 403);
  body.set('token', '0'.repeat(64));
  assert.equal((await post('/reject', body)).status, 403);
  assert.equal(spy.mock.callCount(), 0);
  assert.deepEqual(await bytes(), before);
});

void test('loopback routes reject raw traversal, spoofed host and symlinks', async t => {
  const address = t.mock.method(Server.prototype, 'address');
  const { port, url, demoDir } = await live(t);
  assert.deepEqual(address.mock.calls.at(-1)?.result, { address: '127.0.0.1', family: 'IPv4', port });
  function raw(path: string, host = 'localhost:' + String(port)) {
    return new Promise<number | undefined>((resolve, reject) => {
      get({ hostname: '127.0.0.1', port, path, headers: { host } }, response => {
        response.resume();
        resolve(response.statusCode);
      }).on('error', reject);
    });
  }
  assert.equal(await raw('/', 'evil.invalid'), 403);
  for (const path of ['/../', '/%2e%2e/', '/state/ledger', '/unknown']) assert.equal(await raw(path), 404);
  const wrong = await fetch(url, { method: 'DELETE' });
  assert.equal(wrong.status, 405);
  assert.equal(wrong.headers.get('allow'), 'GET');
  assert.equal(wrong.headers.get('cache-control'), 'no-store');
  for (const name of ['morning-report.html', 'report-data.json', 'control-data.json']) {
    assert.equal(await (await fetch(url + '/' + name)).text(), await readFile(join(demoDir, name), 'utf8'));
  }
  const file = join(demoDir, 'control-data.json');
  await rm(file);
  await symlink('report-data.json', file);
  assert.equal(await raw('/control-data.json'), 404);
});

void test('unmarked directory cannot start', async t => {
  await assert.rejects(startControlServer({ demoDir: await temporary(t) }), /NOT_A_DEMO_DIR/);
});
