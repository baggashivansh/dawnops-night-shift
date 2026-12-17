// Cursor-authored M5 Sonar harness (not product code). Runs REAL static analysis with a LOCAL, ephemeral
// SonarQube Community Build server (Docker container `dawnops-sonarqube`, bound to 127.0.0.1:9000) and the official
// scanner image, then writes schema-v1 result files that src/quality/sonar.ts consumes.
// Usage: node spikes/m5-sonar/run-sonar.ts <out-dir> <git-sha> <candidate-source-file> <candidate-sha> [lcov-file]
// Secrets (admin password, token) live only in a 0700 scratch dir and are never written to <out-dir>.
// This is NOT the event's SonarQube Cloud main-branch gate (that needs an owner-created org/project); it is the
// strongest real Sonar mode available without owner credentials.
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const [outArg, gitSha, candidateFile, candidateSha, lcovArg] = process.argv.slice(2);
if (!outArg || !gitSha || !candidateFile || !candidateSha) throw new Error('usage: run-sonar.ts <out> <git-sha> <candidate-src> <candidate-sha> [lcov]');
const out = resolve(outArg);
const repo = resolve(import.meta.dirname, '../..');
const base = 'http://127.0.0.1:9000';
const scratch = await realpath(await mkdtemp(join(tmpdir(), 'dawnops-sonar-')));
await mkdir(out, { recursive: true });
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

async function api(path: string, auth: string, init: { method?: string; form?: Record<string, string> } = {}) {
  const response = await fetch(base + path, {
    method: init.method ?? 'GET',
    headers: { authorization: auth, ...(init.form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
    body: init.form ? new URLSearchParams(init.form).toString() : undefined,
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${path} -> ${String(response.status)} ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : {}) as Record<string, any>;
}
const basic = (user: string, pass: string) => 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');

// 1. wait for the server
let status: Record<string, any> = {};
for (let i = 0; i < 90; i++) {
  status = await fetch(base + '/api/system/status').then(r => r.json() as Promise<Record<string, any>>, () => ({}));
  if (status.status === 'UP') break;
  await sleep(5000);
}
if (status.status !== 'UP') throw new Error('SonarQube did not become UP');
const version = String(status.version);

// 2. credentials (ephemeral instance): rotate the default admin password, then mint a scoped token
const password = randomBytes(18).toString('base64url') + 'Aa1!';
let admin = basic('admin', 'admin');
await api('/api/users/change_password', admin, { method: 'POST', form: { login: 'admin', previousPassword: 'admin', password } }).catch(() => undefined);
admin = basic('admin', password);
const token = String((await api('/api/user_tokens/generate', admin, { method: 'POST', form: { name: 'dawnops-' + randomBytes(4).toString('hex') } })
  .catch(() => { throw new Error('cannot authenticate: the harness requires a fresh SonarQube instance (docker rm -f dawnops-sonarqube && start a new one)'); })).token);
const auth = basic(token, '');

interface Subject { subject: 'dawnops-source' | 'candidate'; key: string; sha: string; dir: string; sources: string; tests?: string; extra: string[] }
// 3. exact sources: the tracked tree of <git-sha> (git archive), and the candidate file from the verified candidate
const sourceDir = join(scratch, 'source');
await mkdir(sourceDir);
await run('/bin/sh', ['-c', `git -C ${JSON.stringify(repo)} archive ${JSON.stringify(gitSha)} src test spikes package.json tsconfig.json tsconfig.build.json | tar -x -C ${JSON.stringify(sourceDir)}`]);
if (lcovArg) await cp(resolve(lcovArg), join(sourceDir, 'lcov.info'));
const candidateDir = join(scratch, 'candidate');
await mkdir(join(candidateDir, 'src'), { recursive: true });
await cp(resolve(candidateFile), join(candidateDir, 'src/checkout.ts'));
const subjects: Subject[] = [
  { subject: 'dawnops-source', key: 'dawnops-night-shift-source', sha: gitSha, dir: sourceDir, sources: 'src,spikes', tests: process.env.SONAR_SKIP_TESTS === '1' ? undefined : 'test',
    extra: lcovArg ? ['-Dsonar.javascript.lcov.reportPaths=lcov.info'] : [] },
  { subject: 'candidate', key: 'dawnops-night-watch-candidate', sha: candidateSha, dir: candidateDir, sources: 'src', extra: [] },
];

// The built-in "Sonar way" gate only judges *new* code, so a first analysis passes vacuously (no conditions).
// DawnOps evaluates the whole analyzed tree instead: a stricter, overall-code gate evaluated by SonarQube itself.
const overallGate = 'DawnOps overall code';
await api('/api/qualitygates/create', auth, { method: 'POST', form: { name: overallGate } });
const gateConditions: Array<[string, string, string]> = [
  ['bugs', 'GT', '0'], ['vulnerabilities', 'GT', '0'], ['security_hotspots_reviewed', 'LT', '100'],
  ['reliability_rating', 'GT', '1'], ['security_rating', 'GT', '1'], ['sqale_rating', 'GT', '1'],
];
for (const [metric, op, error] of gateConditions) await api('/api/qualitygates/create_condition', auth, { method: 'POST', form: { gateName: overallGate, metric, op, error } });
const results = [];
for (const s of subjects) {
  await api('/api/projects/create', auth, { method: 'POST', form: { name: s.key, project: s.key } }).catch(() => undefined);
  await api('/api/qualitygates/select', auth, { method: 'POST', form: { gateName: overallGate, projectKey: s.key } });
  const scanner = await run('docker', [
    'run', '--rm', '-e', `SONAR_HOST_URL=http://host.docker.internal:9000`, '-e', `SONAR_TOKEN=${token}`,
    '-v', `${s.dir}:/usr/src`, 'sonarsource/sonar-scanner-cli:latest',
    `-Dsonar.projectKey=${s.key}`, `-Dsonar.sources=${s.sources}`, ...(s.tests ? [`-Dsonar.tests=${s.tests}`] : []),
    `-Dsonar.scm.revision=${s.sha}`, '-Dsonar.sourceEncoding=UTF-8', '-Dsonar.typescript.tsconfigPaths=tsconfig.build.json', '-Dsonar.exclusions=**/node_modules/**,**/*.json',
    ...s.extra,
  ], { maxBuffer: 16 * 1024 * 1024, timeout: 15 * 60_000 }).catch(async (error: { stdout?: string; stderr?: string }) => {
    await writeFile(join(out, `${s.subject}.scanner-failure.log`), String(error.stdout ?? '') + String(error.stderr ?? ''));
    throw new Error('scanner failed; see ' + `${s.subject}.scanner-failure.log`);
  });
  await writeFile(join(scratch, `${s.subject}.scanner.log`), scanner.stdout, { mode: 0o600 });
  // the scanner container does not persist report-task.txt on the bind mount; the CE task id is printed in its log
  const ceTaskId = /api\/ce\/task\?id=([0-9a-f-]{36})/.exec(scanner.stdout)?.[1] ?? '';
  if (ceTaskId === '') throw new Error('scanner log has no CE task id');
  let task: Record<string, any> = {};
  for (let i = 0; i < 40; i++) {
    task = (await api(`/api/ce/task?id=${encodeURIComponent(ceTaskId)}`, auth)).task as Record<string, any>;
    if (task.status === 'SUCCESS' || task.status === 'FAILED' || task.status === 'CANCELED') break;
    await sleep(3000);
  }
  const analysisId = String(task.analysisId ?? '');
  const analyses = (await api(`/api/project_analyses/search?project=${encodeURIComponent(s.key)}`, auth)).analyses as Array<Record<string, any>>;
  const analysis = analyses.find(a => a.key === analysisId);
  const gate = (await api(`/api/qualitygates/project_status?analysisId=${encodeURIComponent(analysisId)}`, auth)).projectStatus as Record<string, any>;
  const gateName = String((await api(`/api/qualitygates/get_by_project?project=${encodeURIComponent(s.key)}`, auth)).qualityGate?.name ?? 'unknown');
  const measures = (await api(`/api/measures/component?component=${encodeURIComponent(s.key)}&metricKeys=bugs,vulnerabilities,code_smells,security_hotspots,ncloc`, auth)).component.measures as Array<Record<string, any>>;
  const m = (key: string) => Number(measures.find(x => x.metric === key)?.value ?? 0);
  results.push({
    schemaVersion: 1,
    tool: { name: 'SonarQube Community Build', version, mode: 'local-community' },
    subject: s.subject, projectKey: s.key,
    analyzedSha: String(analysis?.revision ?? ''),
    analysisId, analyzedAt: String(analysis?.date ? new Date(String(analysis.date)).toISOString() : ''),
    ceTaskStatus: String(task.status),
    qualityGate: {
      name: gateName, status: String(gate.status),
      conditions: (gate.conditions as Array<Record<string, any>> | undefined ?? []).map(c => ({
        metric: String(c.metricKey), status: String(c.status), actualValue: c.actualValue === undefined ? null : String(c.actualValue),
        errorThreshold: c.errorThreshold === undefined ? null : String(c.errorThreshold),
      })),
    },
    issues: { bugs: m('bugs'), vulnerabilities: m('vulnerabilities'), codeSmells: m('code_smells'), securityHotspots: m('security_hotspots') },
    measures: { ncloc: m('ncloc') },
  });
  await writeFile(join(out, `sonar-${s.subject}.json`), JSON.stringify(results.at(-1), null, 2) + '\n');
  // sanitized list of open issues (rule, severity, file:line) for human review
  const issues = (await api(`/api/issues/search?componentKeys=${encodeURIComponent(s.key)}&resolved=false&ps=100`, auth)).issues as Array<Record<string, any>>;
  await writeFile(join(out, `sonar-${s.subject}.issues.json`), JSON.stringify(issues.map(i => ({
    rule: i.rule, severity: i.severity, type: i.type, component: String(i.component).replace(`${s.key}:`, ''), line: i.line ?? null, message: i.message,
  })), null, 2) + '\n');
  console.log(`${s.subject}: ce=${String(task.status)} gate=${String(gate.status)} revision=${String(analysis?.revision)} issues=${JSON.stringify(results.at(-1)?.issues)}`);
}
await rm(scratch, { recursive: true, force: true });
