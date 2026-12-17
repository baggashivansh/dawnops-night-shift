import type { Stages } from '../workflow/stages.ts';
export interface InvestigatorConfig {
  fixturesRoot: string; fixtureName: string; evidenceRoot: string; now: () => Date;
  nodePath?: string; checkPath?: string; timeoutMs?: number; restrictFs?: boolean;
}
/** Inspect before and after a bounded, default read-restricted check. Only consistent 0/all-pass
 * or 1/failure with durable evidence yields clean or issue. Otherwise block per README table. */
export const createInvestigator: (config: InvestigatorConfig) => Stages['investigate'] = () => {
  throw new Error('not implemented');
};
