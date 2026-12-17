import { execFile } from 'node:child_process';
import type { CommandRunner } from './types.ts';

export const runner: CommandRunner = {
  run(file, args, { cwd }) {
    return new Promise(resolve => {
      execFile(file, args, {
        cwd, shell: false, timeout: 10_000, killSignal: 'SIGKILL', maxBuffer: 128 * 1024,
      }, (error, stdout, stderr) => {
        const code = error?.code;
        resolve({
          stdout, stderr,
          exitCode: error === null ? 0 : typeof code === 'number' ? code : null,
          timedOut: error?.killed === true,
          ...(typeof code === 'string' ? { spawnError: code } : {}),
        });
      });
    });
  },
};
