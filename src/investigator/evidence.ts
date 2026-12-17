import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { isRunId } from '../run/events.ts';
import type { CheckOutput, Totals } from './result.ts';
import type { FixtureInfo } from './fixture.ts';

type Fixture = Pick<FixtureInfo, 'name' | 'treeSha256'>;
export interface Facts extends CheckOutput {
  kind: 'regression-investigation'; checkSha256: string; fixture: Fixture; verdict: 'issue' | 'clean';
}
export interface Evidence {
  facts: Facts; factsSha256: string; inspectedAt: string; durationMs: number;
  command: { runtime: 'node'; script: string; argv: readonly string[] };
}
export interface EvidenceSink { write(runId: string, evidence: Evidence): Promise<void> }
/** Project fixed-order facts including check byte digest, fixture identity and derived verdict. */
export function buildFacts(output: CheckOutput, checkSha256: string, fixture: Fixture): Facts {
  function totals({ subtotalCents, discountCents, taxCents, shippingCents, totalCents }: Totals) {
    return { subtotalCents, discountCents, taxCents, shippingCents, totalCents };
  }
  return {
    schemaVersion: 1, kind: 'regression-investigation', checkId: output.checkId, checkSha256,
    fixture: { name: fixture.name, treeSha256: fixture.treeSha256 },
    verdict: output.cases.every(c => c.pass) ? 'clean' : 'issue',
    cases: output.cases.map(({ id, expected, observed, pass }) =>
      ({ id, expected: totals(expected), observed: totals(observed), pass })),
  };
}
/** SHA-256 of canonical compact facts only; excludes command, clock and duration. */
export function factsDigest(facts: Facts): string {
  const canonical = buildFacts(facts, facts.checkSha256, facts.fixture);
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}
/** Validate isRunId then publish private investigation.json via fsynced temp and rename. No logs. */
export function createEvidenceSink(rootDir: string): EvidenceSink {
  return { async write(runId, evidence) {
    if (!isRunId(runId)) throw new Error('INVALID_RUN_ID');
    const dir = join(rootDir, runId);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (!(await lstat(dir)).isDirectory()) throw new Error('INVALID_EVIDENCE_DIR');
    const temp = join(dir, `${randomUUID()}.tmp`);
    const file = await open(temp, 'wx', 0o600);
    try {
      try {
        await file.writeFile(JSON.stringify(evidence) + '\n');
        await file.sync();
      } finally { await file.close(); }
      await rename(temp, join(dir, 'investigation.json'));
    } catch (error) {
      await unlink(temp);
      throw error;
    }
  } };
}
