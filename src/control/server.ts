import { randomBytes, timingSafeEqual } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { fixtureName, refreshArtifacts, repository } from '../demo/refresh.ts';
import { FileLedger } from '../ledger/ledger.ts';
import { validateQualityGate } from '../quality/gate.ts';
import { isRunId, type Verified } from '../run/events.ts';
import { parseMorningSummary } from '../summary/morning.ts';
import { ApprovalRejectedError, approveVerified, rejectVerified } from '../workflow/approval.ts';
import { loadControlData } from './generate.ts';
import { renderControlCenter } from './html.ts';

interface Options {
  demoDir: string;
  repoRoot?: string;
  port?: number;
  actor?: string;
  log?: (line: string) => void;
}

const routes = new Map([
  ['/', 'GET'], ['/morning-report.html', 'GET'], ['/report-data.json', 'GET'],
  ['/control-data.json', 'GET'], ['/approve', 'POST'], ['/reject', 'POST']
]);
const links = { report: 'morning-report.html', reportData: 'report-data.json' };
const notices = new Set(['APPROVED', 'REJECTED', 'NOT_AWAITING_REVIEW', 'CANDIDATE_MISMATCH',
  'EVIDENCE_MISMATCH', 'CANDIDATE_CHANGED', 'QUALITY_GATE_NOT_READY', 'BAD_REQUEST']);
const hex = /^[a-f0-9]{64}$/i;
const host = '127.0.0.1';

function noticeFrom(query: string) {
  const values = new URLSearchParams(query).getAll('notice');
  const [kind, code, extra] = values[0]?.split(':') ?? [];
  if (values.length === 1 && (kind === 'ok' || kind === 'error') && code && notices.has(code) && extra === undefined) {
    return { notice: { kind, code } } as const;
  }
  return {};
}

async function regularFile(path: string) {
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    if (!(await file.stat()).isFile()) throw new Error('NOT_FILE');
    return await file.readFile();
  } finally {
    await file.close();
  }
}

async function metadata(root: string) {
  if (await realpath(root) !== root) throw new Error('INVALID_STATE');
  const value: unknown = JSON.parse((await regularFile(join(root, 'run.json'))).toString());
  if (!value || typeof value !== 'object' || !('runId' in value) || !isRunId(value.runId)
    || !('fixtureName' in value) || value.fixtureName !== fixtureName) throw new Error('INVALID_STATE');
  return { runId: value.runId, fixtureName: value.fixtureName };
}

async function context(options: Options) {
  // The local operator attests this label. It is not an authenticated identity.
  const { actor = 'local-reviewer', repoRoot = repository, log } = options;
  if (!/^[\w.@-]{1,64}$/.test(actor)) throw new Error('INVALID_ACTOR');
  const outDir = await realpath(options.demoDir).catch(() => null);
  if (!outDir || !await regularFile(join(outDir, '.dawnops-demo')).catch(() => null)) throw new Error('NOT_A_DEMO_DIR');
  const root = join(outDir, 'state');
  const sources = { runDir: join(outDir, 'run'), qualityPath: join(outDir, 'quality-gate.json'),
    negativeControlsPath: join(repoRoot, 'evidence/m4/negative-controls/m4-negative-controls.json') };
  return { ...await metadata(root), root, outDir, repoRoot, actor, log, sources, csrfToken: randomBytes(32).toString('hex') };
}
type Context = Awaited<ReturnType<typeof context>>;

async function ready(ctx: Context) {
  try {
    const summary = parseMorningSummary((await regularFile(join(ctx.sources.runDir, 'morning-summary.json'))).toString());
    const value: unknown = JSON.parse((await regularFile(ctx.sources.qualityPath)).toString());
    const gate = validateQualityGate(value, summary);
    if (summary.runId === ctx.runId && gate.overall === 'READY_FOR_REVIEW') return gate.candidateSha;
  } catch (error) {
    ctx.log?.(String(error));
  }
  return null;
}

async function decide(ctx: Context, path: string, fields: Verified) {
  try {
    const { root, runId, actor, outDir, repoRoot } = ctx;
    const approving = path === '/approve';
    const gatedSha = approving ? await ready(ctx) : null;
    if (approving && !gatedSha) return 'error:QUALITY_GATE_NOT_READY';
    if ((await metadata(root)).runId !== runId) return 'error:BAD_REQUEST';
    const ledger = await FileLedger.open({ root: join(root, 'ledger') });
    const { state } = await ledger.read(runId);
    if (state.signal.ref !== `fixture:${ctx.fixtureName}`) return 'error:BAD_REQUEST';
    const decision = { ledger, runId, actor, ...fields };
    if (approving) {
      if (gatedSha !== state.verified?.candidateSha) return 'error:QUALITY_GATE_NOT_READY';
      const authoritative = { fixturesRoot: join(root, 'fixtures'), fixtureName: ctx.fixtureName };
      await approveVerified({ ...decision, authoritative, workRoot: join(root, 'work') });
    } else {
      await rejectVerified({ ...decision, reasonCode: 'HUMAN_REJECTED' });
    }
    await refreshArtifacts({ outDir, repoRoot });
    return approving ? 'ok:APPROVED' : 'ok:REJECTED';
  } catch (error) {
    if (error instanceof ApprovalRejectedError) return 'error:' + error.code;
    ctx.log?.(String(error));
    return 'error:BAD_REQUEST';
  }
}

function decisionQueue(ctx: Context) {
  let tail = Promise.resolve();
  return (path: string, fields: Verified) => {
    const result = tail.then(() => decide(ctx, path, fields));
    tail = result.then(() => undefined, () => undefined);
    return result;
  };
}

function sameOrigin(req: IncomingMessage, port: number) {
  const headers = req.headersDistinct;
  const [authority] = headers.host ?? [];
  const [origin] = headers.origin ?? [];
  const sites = headers['sec-fetch-site'];
  const isLoopbackIp = authority === `127.0.0.1:${String(port)}`;
  const expectedOrigin = isLoopbackIp ? `http://127.0.0.1:${String(port)}` : `http://localhost:${String(port)}`;
  return headers.host?.length === 1 && (isLoopbackIp || authority === `localhost:${String(port)}`)
    && (!headers.origin || (headers.origin.length === 1 && origin === expectedOrigin))
    && (!sites || (sites.length === 1 && (sites[0] === 'same-origin' || sites[0] === 'none')));
}

async function form(req: IncomingMessage, csrfToken: string): Promise<Verified | number> {
  const type = req.headers['content-type']?.split(';')[0]?.trim().toLowerCase();
  if (type !== 'application/x-www-form-urlencoded' || req.headersDistinct['content-type']?.length !== 1) return 415;
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    if (!Buffer.isBuffer(chunk)) return 400;
    size += chunk.length;
    if (size > 2048) return 413;
    chunks.push(chunk);
  }
  const params = new URLSearchParams(Buffer.concat(chunks).toString());
  const token = params.get('token') ?? '';
  if (!hex.test(token) || !timingSafeEqual(Buffer.from(token), Buffer.from(csrfToken))) return 403;
  const candidateSha = params.get('candidateSha') ?? '';
  const evidenceDigest = params.get('evidenceDigest') ?? '';
  if (params.size !== 3 || !hex.test(candidateSha) || !hex.test(evidenceDigest)) return 400;
  return { candidateSha, evidenceDigest };
}

function secure(res: ServerResponse) {
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
}

function fail(res: ServerResponse, status: number) {
  res.writeHead(status);
  return res.end('BAD_REQUEST');
}

async function render(ctx: Context, res: ServerResponse, path: string, query: string) {
  if (path === '/') {
    const data = await loadControlData(ctx.sources);
    if (data.shift.runId !== ctx.runId) return fail(res, 400);
    const mode = { kind: 'live', csrfToken: ctx.csrfToken, ...noticeFrom(query) } as const;
    const html = renderControlCenter(data, mode, links);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(html);
  }
  const name = path === '/morning-report.html' ? links.report : path === '/report-data.json' ? links.reportData : 'control-data.json';
  const bytes = await regularFile(join(ctx.outDir, name)).catch(() => null);
  if (!bytes) return fail(res, 404);
  const mime = name === links.report ? 'text/html' : 'application/json';
  res.setHeader('Content-Type', mime + '; charset=utf-8');
  return res.end(bytes);
}

function handler(ctx: Context) {
  const enqueue = decisionQueue(ctx);
  return async (req: IncomingMessage, res: ServerResponse, port: number) => {
    secure(res);
    if (!sameOrigin(req, port)) return fail(res, 403);
    // Match the raw target, before URL normalization can erase traversal segments.
    const target = req.url ?? '';
    const index = target.indexOf('?');
    const path = index < 0 ? target : target.slice(0, index);
    const method = routes.get(path);
    if (!method) return fail(res, 404);
    if (req.method !== method) {
      res.setHeader('Allow', method);
      return fail(res, 405);
    }
    if (method === 'GET') return render(ctx, res, path, index < 0 ? '' : target.slice(index + 1));
    const fields = await form(req, ctx.csrfToken);
    if (typeof fields === 'number') {
      req.resume();
      return fail(res, fields);
    }
    const notice = await enqueue(path, fields);
    res.writeHead(303, { Location: '/?notice=' + notice });
    return res.end();
  };
}

export async function startControlServer(options: Options) {
  const ctx = await context(options);
  const handle = handler(ctx);
  const server = createServer({ requireHostHeader: false }, (req, res) => {
    void handle(req, res, port).catch((error: unknown) => {
      ctx.log?.(String(error));
      fail(res, 400);
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string' || address.address !== host) {
    server.close();
    throw new Error('INVALID_LISTENER');
  }
  const { port } = address;
  function close() {
    return new Promise<void>((resolve, reject) => {
      server.close(error => {
        if (error) reject(error);
        else resolve();
      });
    });
  }
  return { url: `http://127.0.0.1:${String(port)}`, port, close };
}
