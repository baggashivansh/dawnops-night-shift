import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildFacts, createEvidenceSink, factsDigest } from './evidence.ts';
import { inspectFixture, type FixtureInfo } from './fixture.ts';
import { parseCheckOutput } from './result.ts';
import { runBounded, type RunResult } from './runner.ts';
import type { Stages } from '../workflow/stages.ts';
export interface InvestigatorConfig {
  fixturesRoot: string; fixtureName: string; evidenceRoot: string; now: () => Date;
  nodePath?: string; checkPath?: string; timeoutMs?: number; restrictFs?: boolean;
}
/** Inspect before and after a bounded, default read-restricted check. Only consistent 0/all-pass
 * or 1/failure with durable evidence yields clean or issue. Otherwise block per README table. */
export function createInvestigator(config: InvestigatorConfig): Stages['investigate'] {
  const inspect = () => inspectFixture(config.fixturesRoot, config.fixtureName);
  const sink = createEvidenceSink(config.evidenceRoot);
  return async ({ runId }) => {
    const fixture = await inspect().catch(() => null);
    if (!fixture) return blocked('FIXTURE_INVALID');
    const start = performance.now();
    const check = await execute(config, fixture.dir).catch(() => null);
    if (!check) return blocked('RUNTIME_UNAVAILABLE');
    const durationMs = Math.round(performance.now() - start);
    const after = await inspect().catch(() => null);
    if (!after) return blocked('FIXTURE_INVALID');
    if (after.dir !== fixture.dir || after.treeSha256 !== fixture.treeSha256) return blocked('FIXTURE_CHANGED');
    const result = classify(check.result, check.sha256, fixture);
    if ('reasonCode' in result) return result;
    const evidenceDigest = factsDigest(result);
    try {
      await sink.write(runId, {
        facts: result, factsSha256: evidenceDigest, inspectedAt: config.now().toISOString(), durationMs,
        command: { runtime: 'node', script: 'checks/checkout-total', argv: [fixture.name] },
      });
    } catch { return blocked('EVIDENCE_WRITE_FAILED'); }
    return { outcome: result.verdict, evidenceDigest };
  };
}

type CheckConfig = Omit<InvestigatorConfig, 'now' | 'evidenceRoot'>;
export async function runTrustedCheck(config: CheckConfig) {
  const inspect = () => inspectFixture(config.fixturesRoot, config.fixtureName).catch(() => null);
  const fixture = await inspect();
  if (!fixture) return blocked('FIXTURE_INVALID');
  const check = await execute(config, fixture.dir).catch(() => null);
  if (!check) return blocked('RUNTIME_UNAVAILABLE');
  const after = await inspect();
  if (!after) return blocked('FIXTURE_INVALID');
  if (after.dir !== fixture.dir || after.treeSha256 !== fixture.treeSha256) return blocked('FIXTURE_CHANGED');
  const result = classify(check.result, check.sha256, fixture);
  return 'reasonCode' in result ? result : { outcome: result.verdict };
}

async function execute(config: CheckConfig, dir: string) {
  const script = `./checks/checkout-total${extname(import.meta.filename)}`;
  const check = await realpath(config.checkPath ?? fileURLToPath(new URL(script, import.meta.url)));
  const sha256 = createHash('sha256').update(await readFile(check)).digest('hex');
  const permissions = config.restrictFs === false ? [] : [
    '--permission', `--allow-fs-read=${check}`, `--allow-fs-read=${dir}`,
  ];
  const result = await runBounded({
    command: config.nodePath ?? process.execPath, args: [...permissions, '--no-warnings', check, dir],
    cwd: dir, env: {}, timeoutMs: Math.max(100, Math.min(60000, config.timeoutMs ?? 15000)),
    maxStdoutBytes: 8192, maxStderrBytes: 8192,
  });
  return { result, sha256 };
}

function blocked(reasonCode: string) { return { outcome: 'blocked' as const, reasonCode }; }

function classify(result: RunResult, sha256: string, fixture: FixtureInfo) {
  switch (result.kind) {
    case 'timeout': return blocked('CHECK_TIMEOUT');
    case 'output-too-large': return blocked('CHECK_OUTPUT_TOO_LARGE');
    case 'signaled': return blocked('CHECK_SIGNALED');
    case 'spawn-failed': return blocked(result.code === 'OUTPUT_NOT_UTF8' ? 'CHECK_OUTPUT_MALFORMED' : 'RUNTIME_UNAVAILABLE');
    case 'exited': {
      if (result.exitCode !== 0 && result.exitCode !== 1) return blocked('CHECK_EXIT_UNEXPECTED');
      try {
        const facts = buildFacts(parseCheckOutput(result.stdout), sha256, fixture);
        if ((result.exitCode === 0) !== (facts.verdict === 'clean')) return blocked('CHECK_RESULT_MISMATCH');
        return facts;
      } catch { return blocked('CHECK_OUTPUT_MALFORMED'); }
    }
  }
}
