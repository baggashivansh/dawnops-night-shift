import { readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createRepairStages, type RepairConfig } from '../repair/index.ts';
import type { Stages } from '../workflow/stages.ts';
import { hash } from './checks.ts';
import { verifyCandidate, type VerifierConfig } from './verifier.ts';

export function pinChecks() {
  function pin(name: string) {
    const path = join(import.meta.dirname,'../investigator/checks',name+extname(import.meta.filename));
    return {path,sha256:hash(readFileSync(path)),checkId:name+'-v1'};
  }
  return {regression:pin('checkout-total'),suite:pin('checkout-suite')};
}
type Options = Omit<VerifierConfig,'checks'> & Partial<Pick<VerifierConfig,'checks'>>;
export function createVerifiedStages(repairConfig: RepairConfig, options: Options): Stages {
  const config = {...options,checks:options.checks ?? pinChecks()};
  return {...createRepairStages(repairConfig),verify:({runId,attempt,candidateSha}) =>
    verifyCandidate(config,{runId,attempt,candidateSha})};
}
