import { chatgptAuthenticated, noProviders, toolVersion, vortexPhase } from './parse.ts';
import type { Probe } from './probe.ts';

function version(file: string, category = file, pin?: string): Probe {
  return {
    id: `${category}.version`, file, args: ['--version'],
    evaluate(stdout) {
      const found = toolVersion(stdout);
      if (!found) return ['unknown', 'unrecognized version'];
      if (pin) {
        const matches = file === 'tirion' ? stdout.trimStart().startsWith(`tirion ${pin}`)
          : stdout.trim().replace(/^(?:omega\s+)?v?/iu, '') === pin;
        if (!matches) return ['warn', `version drift: ${found} (expected ${pin})`];
      }
      return ['ok', found];
    },
  };
}

export const tools: Probe[] = [
  version('npm'), version('git'), version('omega', 'omega', '1.3.0'),
  {
    id: 'omega.auth', file: 'omega', args: ['auth', 'status'],
    evaluate: (out, err) => noProviders(`${out}\n${err}`)
      ? ['ok', 'none configured (expected: DawnOps uses no Omega LLM)']
      : ['warn', 'model provider(s) configured; policy review needed'],
  },
  version('tirion', 'tirion', '0.4.0.980'),
  {
    id: 'tirion.auth', file: 'tirion', args: ['auth', 'status'],
    evaluate: out => chatgptAuthenticated(out) ? ['ok', 'authenticated'] : ['fail', 'not authenticated'],
  },
  version('gh', 'github'),
  {
    id: 'github.auth', file: 'gh', args: ['auth', 'status'],
    evaluate: () => ['ok', 'authenticated'],
    onExit: () => ['warn', 'not authenticated'],
  },
  {
    id: 'vortex.phase', file: 'tirion', args: ['vortex', 'status', '--json'],
    onExit: (_, out) => ['warn', vortexPhase(out) ?? 'command failed'],
    evaluate(out) {
      const phase = vortexPhase(out);
      if (!phase) return ['unknown', 'invalid phase response'];
      return [phase === 'ready' ? 'ok' : 'warn', phase];
    },
  },
];
