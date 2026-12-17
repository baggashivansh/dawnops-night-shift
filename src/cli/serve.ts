import { resolve } from 'node:path';
import { startControlServer } from '../control/server.ts';

function parse(args: string[], cwd: string) {
  const seen = new Set<string>();
  let demoDir = '';
  let port = 4173;
  let actor = 'local-reviewer';
  for (let i = 1; i < args.length; i += 2) {
    const flag = args[i];
    const value = args[i + 1];
    if (!flag || seen.has(flag) || !value || value.startsWith('--')) return null;
    seen.add(flag);
    if (flag === '--dir') demoDir = resolve(cwd, value);
    else if (flag === '--port' && /^\d{1,5}$/.test(value) && Number(value) <= 65535) port = Number(value);
    else if (flag === '--actor' && /^[\w.@-]{1,64}$/.test(value)) actor = value;
    else return null;
  }
  return demoDir ? { demoDir, port, actor } : null;
}

function waitForSignal() {
  return new Promise<void>(resolve => {
    function stop() {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      resolve();
    }
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
  });
}

export async function serveCommand(args: string[], cwd: string, write = (text: string) => { process.stdout.write(text); }) {
  const options = parse(args, cwd);
  if (!options) {
    const detail = args.length === 1 ? 'serve: not available in this build phase without an explicit --dir\n' : '';
    return { code: 2, stdout: '', stderr: detail + 'Usage: dawnops serve --dir DIR [--port N] [--actor NAME]\n' };
  }
  try {
    const server = await startControlServer(options);
    try {
      const stopped = waitForSignal();
      write(`DawnOps Control Center (live): ${server.url}\n`);
      write('Local only. Approval goes through approveVerified; nothing is merged or deployed.\n');
      await stopped;
    } finally {
      await server.close();
    }
    return { code: 0, stdout: '', stderr: '' };
  } catch {
    return { code: 1, stdout: '', stderr: 'Control Center unavailable\n' };
  }
}
