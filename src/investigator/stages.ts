import type { Stages } from '../workflow/stages.ts';
import type { InvestigatorConfig } from './investigator.ts';
/** Real investigation; plan stub hashes m2-plan-stub:<runId>; both later stages block NOT_IMPLEMENTED_IN_M2. */
export const createNightWatchStages: (config: InvestigatorConfig) => Stages = () => {
  throw new Error('not implemented');
};
