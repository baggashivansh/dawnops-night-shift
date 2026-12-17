import type { Stages } from '../workflow/stages.ts';
import { createHash } from 'node:crypto';
import { createInvestigator, type InvestigatorConfig } from './investigator.ts';
/** Real investigation; plan stub hashes m2-plan-stub:<runId>; both later stages block NOT_IMPLEMENTED_IN_M2. */
export function createNightWatchStages(config: InvestigatorConfig): Stages {
  const blocked = () => Promise.resolve({ outcome: 'blocked' as const, reasonCode: 'NOT_IMPLEMENTED_IN_M2' });
  return {
    investigate: createInvestigator(config),
    plan: ({ runId }) => Promise.resolve({ outcome: 'ok',
      planDigest: createHash('sha256').update(`m2-plan-stub:${runId}`).digest('hex') }),
    implement: blocked,
    verify: blocked,
  };
}
