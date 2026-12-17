export interface Result {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnError?: string;
}

export interface CommandRunner {
  run(file: string, args: readonly string[], options: { cwd: string }): Promise<Result>;
}

export interface Context {
  runner: CommandRunner;
  cwd: string;
  env: Readonly<Record<string, string | undefined>>;
  nodeVersion: string;
  clock: () => Date;
}

export type Status = 'ok' | 'warn' | 'fail' | 'unknown';
export interface Check {
  id: string;
  category: string;
  status: Status;
  summary: string;
}

export interface Report {
  schemaVersion: 1;
  generatedAt: string;
  ok: boolean;
  summary: Record<Status, number>;
  checks: Check[];
}
