export interface RunSpec {
  command: string; args: readonly string[]; cwd: string; timeoutMs: number;
  maxStdoutBytes: number; maxStderrBytes: number; env: Readonly<Record<string, string>>;
}
export type RunResult = { kind: 'exited'; exitCode: number; stdout: string; stderr: string }
  | { kind: 'signaled'; signal: string } | { kind: 'timeout' }
  | { kind: 'output-too-large'; stream: 'stdout' | 'stderr' } | { kind: 'spawn-failed'; code: string };
/** Detached direct spawn with only supplied env and piped output. Kill group on deadline or stream
 * overflow, reap and release resources before settling once. Fatal decode maps to OUTPUT_NOT_UTF8. */
export const runBounded: (spec: RunSpec) => Promise<RunResult> = () => {
  throw new Error('not implemented');
};
