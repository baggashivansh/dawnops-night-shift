import { spawn } from 'node:child_process';

export interface RunSpec {
  onSpawn?: (pid: number | undefined) => void;
  command: string; args: readonly string[]; cwd: string; timeoutMs: number;
  maxStdoutBytes: number; maxStderrBytes: number; env: Readonly<Record<string, string>>;
}
export type RunResult = { kind: 'exited'; exitCode: number; stdout: string; stderr: string }
  | { kind: 'signaled'; signal: string } | { kind: 'timeout' }
  | { kind: 'output-too-large'; stream: 'stdout' | 'stderr' } | { kind: 'spawn-failed'; code: string };
// CoreFoundation adds this key during Node startup even with an empty spawn environment.
// Restore the requested environment before user code runs, without touching its argv.
function runtimeArgs(spec: RunSpec) {
  if (process.platform !== 'darwin' || spec.command !== process.execPath
    || Object.hasOwn(spec.env, '__CF_USER_TEXT_ENCODING')) return spec.args;
  const cleanup = 'Reflect.deleteProperty(process.env,"__CF_USER_TEXT_ENCODING")';
  return [`--import=data:text/javascript,${encodeURIComponent(cleanup)}`, ...spec.args];
}

/** Detached direct spawn with only supplied env and piped output. Kill group on deadline or stream
 * overflow, reap and release resources before settling once. Fatal decode maps to OUTPUT_NOT_UTF8. */
export function runBounded(spec: RunSpec): Promise<RunResult> {
  return new Promise<RunResult>(resolve => {
    const child = spawn(spec.command, runtimeArgs(spec), {
      shell: false, detached: true, cwd: spec.cwd, env: spec.env, stdio: ['ignore', 'pipe', 'pipe'],
    });
    spec.onSpawn?.(child.pid);
    let failure: RunResult | undefined;
    function stop(result: RunResult) {
      if (failure) return;
      failure = result;
      if (child.pid) {
        try { process.kill(-child.pid, 'SIGKILL'); }
        catch { child.kill('SIGKILL'); }
      }
    }
    const timer = setTimeout(() => { stop({ kind: 'timeout' }); }, spec.timeoutMs);
    child.once('error', (error: NodeJS.ErrnoException) => {
      failure ??= { kind: 'spawn-failed', code: error.code ?? 'SPAWN_FAILED' };
    });
    function capture(stream: 'stdout' | 'stderr', limit: number) {
      const chunks: Buffer[] = [];
      let size = 0;
      function receive(chunk: Buffer) {
        if (failure) return;
        size += chunk.length;
        if (size > limit) stop({ kind: 'output-too-large', stream });
        else chunks.push(chunk);
      }
      const pipe = child[stream];
      pipe.on('data', receive);
      pipe.once('error', () => { stop({ kind: 'spawn-failed', code: 'PIPE_ERROR' }); });
      pipe.once('close', () => { pipe.off('data', receive); });
      return () => new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
    }
    const stdout = capture('stdout', spec.maxStdoutBytes);
    const stderr = capture('stderr', spec.maxStderrBytes);
    // close follows process exit and draining both pipes, including buffered overflow.
    child.once('close', (exitCode, signal) => {
      clearTimeout(timer);
      if (failure) { resolve(failure); return; }
      if (exitCode === null) { resolve({ kind: 'signaled', signal: signal ?? 'UNKNOWN' }); return; }
      try { resolve({ kind: 'exited', exitCode, stdout: stdout(), stderr: stderr() }); }
      catch { resolve({ kind: 'spawn-failed', code: 'OUTPUT_NOT_UTF8' }); }
    });
  }).catch(() => ({ kind: 'spawn-failed', code: 'SPAWN_FAILED' }));
}
