import type { Probe } from './probe.ts';

function ignored(name: string, path: string): Probe {
  return {
    id: `workspace.ignore-${name}`, file: 'git', args: ['check-ignore', '-q', path],
    evaluate: () => ['ok', 'ignored'],
    onExit: () => ['fail', 'ignore not confirmed'],
  };
}

export const workspace: Probe[] = [
  {
    id: 'workspace.worktree', file: 'git', args: ['rev-parse', '--is-inside-work-tree'],
    evaluate: out => out.trim() === 'true' ? ['ok', 'inside work tree'] : ['fail', 'not a work tree'],
  },
  {
    id: 'git.branch', file: 'git', args: ['branch', '--show-current'],
    evaluate(out) {
      const branch = out.trim();
      if (!branch) return ['warn', 'detached HEAD'];
      return /^[\w.-]+(?:\/[\w.-]+)*$/u.test(branch) && branch.length <= 128
        ? ['ok', branch] : ['unknown', 'unrecognized branch'];
    },
  },
  {
    id: 'git.dirty', file: 'git', args: ['--no-optional-locks', 'status', '--porcelain'],
    evaluate: out => ['ok', String(out.split('\n').filter(Boolean).length)],
  },
  ignored('omega', '.omega/x'), ignored('tirion', '.tirion/x'), ignored('env', '.env'),
  {
    id: 'workspace.env-tracked', file: 'git', args: ['ls-files', '--error-unmatch', '.env'],
    evaluate: () => ['fail', 'tracked'],
    onExit: code => code === 1 ? ['ok', 'not tracked'] : ['unknown', 'tracking not determined'],
  },
];
