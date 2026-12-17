import { execFile } from 'node:child_process';
import { access, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { runBounded } from '../investigator/runner.ts';

export interface WorkerConfig {
  omegaPath?: string; workerCommand?: string; hostTirionDir: string; pathEnv: string;
  deadlineMs: number; now: () => Date; killGraceMs?: number;
}
export interface WorkerRecord {
  startedAt: string; deadline: string; endedAt: string; durationMs: number; omegaPid: number | null;
  outcome: 'exited' | 'watchdog-killed' | 'spawn-failed'; exitCode: number | null;
  omega: { status: string | null; workerStatus: string | null; workerExitCode: number | null; timedOut: boolean | null } | null;
  tirion: { outcome: string | null; exitClassification: string | null; sessionId: string | null; toolCalls: number | null } | null;
  sweptProcesses: number;
}
interface Workspace { dir: string; home: string; attemptDir: string }
function object(value: unknown): Record<string,unknown> | null {
  if (typeof value === 'string') {
    try { value = JSON.parse(value); } catch { return null; }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : null;
}
const token = (v: unknown) => typeof v === 'string' && /^[\w.-]{1,128}$/.test(v) ? v : null;
const integer = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) ? v : null;
function extract(record: WorkerRecord, stdout: string) {
  const response = object(stdout);
  if (!response) return;
  const result = object(response.result);
  record.omega = {
    status: token(response.status), workerStatus: token(result?.status), workerExitCode: integer(result?.exitCode),
    timedOut: typeof result?.timedOut === 'boolean' ? result.timedOut : null,
  };
  const worker = object(result?.stdout);
  if (worker) record.tirion = {
    outcome: token(object(worker.outcome)?.status), exitClassification: token(worker.exit_classification),
    sessionId: token(worker.session_id), toolCalls: integer(object(worker.tools)?.calls),
  };
}
async function sweep(dir: string) {
  const {stdout} = await promisify(execFile)('/bin/ps',['-ax','-o','pid=,command='],{timeout:3000,maxBuffer:8388608});
  const escaped = dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const attempt = new RegExp(escaped + '(?=/|\\s|$)');
  let count = 0;
  for (const line of stdout.split('\n')) {
    const pid = Number(/^\s*(\d+)\s/.exec(line)?.[1]);
    if (!(pid > 1) || pid === process.pid || pid === process.ppid || !attempt.test(line)) continue;
    try { process.kill(pid,'SIGKILL'); count++; } catch { /* already gone or not owned */ }
  }
  return count;
}
async function prepare(ws: Workspace, host: string, text: string) {
  const task = join(ws.attemptDir,'task.md');
  await writeFile(task,text,{flag:'wx',mode:0o600});
  const home = join(ws.home,'.tirion');
  await mkdir(join(home,'auth/accounts'),{recursive:true,mode:0o700});
  for (const part of ['auth/accounts/openai_codex','config']) {
    const path = join(host,part);
    await access(path);
    await symlink(path,join(home,part));
  }
  const omegaHome = join(ws.attemptDir,'omega-home');
  await mkdir(omegaHome,{mode:0o700});
  return {task,omegaHome};
}
function argv(ws: Workspace, command: string, task: string, timeout: number) {
  const args = ['--cd',ws.dir,'--access','workspace','--prompt-permission-mode','fail-on-ask',
    '--shell-sandbox','required','--format','result-json','--prompt','-'];
  return ['subagent','run','--command',command,...args.flatMap(arg => ['--arg',arg]),
    '--task-file',task,'--cwd',ws.dir,'--env',`HOME=${ws.home}`,'--timeout-ms',String(timeout),
    '--store',join(ws.attemptDir,'subagent-sessions.json'),'--json'];
}
export async function runRepairWorker(config: WorkerConfig, ws: Workspace, contractText: string): Promise<WorkerRecord> {
  const start = config.now(), clock = performance.now();
  const timeout = Math.max(1000,Math.min(1800000,Math.trunc(config.deadlineMs) || 1000));
  const grace = Math.max(0,Math.min(1000,config.killGraceMs ?? 250));
  const record: WorkerRecord = {
    startedAt:start.toISOString(),deadline:new Date(start.getTime()+timeout+grace).toISOString(),endedAt:'',durationMs:0,
    omegaPid:null,outcome:'spawn-failed',exitCode:null,omega:null,tirion:null,sweptProcesses:0,
  };
  if (!isAbsolute(ws.attemptDir) || ws.home !== join(ws.attemptDir,'home') || ws.dir !== join(ws.attemptDir,'candidate')) return record;
  try {
    const {task,omegaHome} = await prepare(ws,config.hostTirionDir,contractText);
    const result = await runBounded({
      command:config.omegaPath ?? 'omega',args:argv(ws,config.workerCommand ?? 'tirion',task,timeout),
      env:{PATH:config.pathEnv,HOME:omegaHome},cwd:ws.dir,timeoutMs:timeout+grace,
      maxStdoutBytes:8388608,maxStderrBytes:1048576,onSpawn(pid) { record.omegaPid = pid ?? null; },
    });
    if (result.kind === 'timeout') record.outcome = 'watchdog-killed';
    if (result.kind === 'exited') {
      record.outcome = 'exited'; record.exitCode = result.exitCode;
      extract(record,result.stdout);
    }
  } catch { record.outcome = 'spawn-failed'; }
  finally {
    record.sweptProcesses = await sweep(ws.attemptDir).catch(() => 0);
    record.endedAt = config.now().toISOString();
    record.durationMs = Math.round(performance.now()-clock);
    await rm(ws.home,{recursive:true,force:true});
  }
  return record;
}
