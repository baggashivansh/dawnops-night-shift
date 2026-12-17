import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, join, parse } from 'node:path';
import { runBounded } from '../investigator/runner.ts';
import { parseCheckOutput } from '../investigator/result.ts';

export const hash = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
interface Options {
  nodePath?: string;
  checkSourcePath: string;
  expectedCheckSha256: string;
  checkId: string;
  dir: string;
  workDir: string;
  timeoutMs: number;
}
const blocked = (reasonCode: string) => ({kind:'blocked' as const,reasonCode});
async function copyCheck(options: Options) {
  const bytes = await readFile(options.checkSourcePath);
  if (hash(bytes) !== options.expectedCheckSha256) return null;
  await mkdir(options.workDir,{recursive:true,mode:0o700});
  const root = await realpath(options.workDir);
  const folder = join(root,'checks');
  await mkdir(folder,{recursive:true,mode:0o700});
  if (await realpath(folder) !== folder) return null;
  const copy = join(folder,basename(parse(options.checkSourcePath).name)+'.ts');
  await writeFile(copy,bytes,{flag:'wx',mode:0o400});
  return hash(await readFile(copy)) === options.expectedCheckSha256 ? await realpath(copy) : null;
}
export async function runVerificationCheck(options: Options) {
  const copy = await copyCheck(options).catch(() => null);
  if (!copy) return blocked('CHECK_REPLACED');
  const dir = await realpath(options.dir);
  const start = performance.now();
  const result = await runBounded({command:options.nodePath ?? process.execPath,
    args:['--permission',`--allow-fs-read=${copy}`,`--allow-fs-read=${dir}`,'--no-warnings',copy,dir],
    cwd:dir,env:{},timeoutMs:Math.max(1000,Math.min(60000,options.timeoutMs)),maxStdoutBytes:8192,maxStderrBytes:8192});
  const durationMs = Math.round(performance.now()-start);
  switch (result.kind) {
    case 'timeout': return blocked('CHECK_TIMEOUT');
    case 'output-too-large': return blocked('CHECK_OUTPUT_TOO_LARGE');
    case 'signaled': return blocked('CHECK_SIGNALED');
    case 'spawn-failed': return blocked(result.code === 'OUTPUT_NOT_UTF8' ? 'CHECK_OUTPUT_MALFORMED' : 'RUNTIME_UNAVAILABLE');
    case 'exited': {
      const {exitCode,stdout} = result;
      if (exitCode !== 0 && exitCode !== 1) return blocked('CHECK_EXIT_UNEXPECTED');
      try {
        const output = parseCheckOutput(stdout);
        if (output.checkId !== options.checkId) return blocked('CHECK_OUTPUT_MALFORMED');
        const cases = output.cases.map(({id,pass}) => ({id,pass}));
        if ((exitCode === 0) !== cases.every(c => c.pass)) return blocked('CHECK_RESULT_MISMATCH');
        return {kind:exitCode === 0 ? 'pass' as const : 'fail' as const,checkId:output.checkId,
          checkSha256:options.expectedCheckSha256,exitCode,resultSha256:hash(stdout),cases,durationMs};
      } catch { return blocked('CHECK_OUTPUT_MALFORMED'); }
    }
  }
}
