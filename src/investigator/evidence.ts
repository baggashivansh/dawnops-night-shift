import type { CheckOutput } from './result.ts';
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
export const buildFacts: (output: CheckOutput, checkSha256: string, fixture: Fixture) => Facts = () => {
  throw new Error('not implemented');
};
/** SHA-256 of canonical compact facts only; excludes command, clock and duration. */
export const factsDigest: (facts: Facts) => string = () => { throw new Error('not implemented'); };
/** Validate isRunId then publish private investigation.json via fsynced temp and rename. No logs. */
export const createEvidenceSink: (rootDir: string) => EvidenceSink = () => { throw new Error('not implemented'); };
