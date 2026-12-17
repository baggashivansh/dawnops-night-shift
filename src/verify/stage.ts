import { resolve } from 'node:path';
import { createRepairStages, type RepairConfig } from '../repair/index.ts';
import type { Stages } from '../workflow/stages.ts';
import { loadTrustedManifest, pinsFromManifest } from './manifest.ts';
import { verifyCandidate, type VerifierConfig } from './verifier.ts';

export function pinChecks() {
  return pinsFromManifest(loadTrustedManifest(), resolve(import.meta.dirname,'../..'));
}
type Options = Omit<VerifierConfig,'checks'> & Partial<Pick<VerifierConfig,'checks'>>;
export function createVerifiedStages(repairConfig: RepairConfig, options: Options): Stages {
  const config = {...options,checks:options.checks ?? pinChecks()};
  return {...createRepairStages(repairConfig),verify:({runId,attempt,candidateSha}) =>
    verifyCandidate(config,{runId,attempt,candidateSha})};
}
