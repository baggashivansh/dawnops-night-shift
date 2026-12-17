export interface Totals {
  subtotalCents: number; discountCents: number; taxCents: number; shippingCents: number; totalCents: number;
}
export interface CheckCase { id: string; expected: Totals; observed: Totals; pass: boolean }
export interface CheckOutput { schemaVersion: 1; checkId: string; cases: readonly CheckCase[] }
export class CheckOutputError extends Error { declare readonly code: string }
/** Require exact compact v1 JSON plus LF, <=8192 bytes, valid IDs, 1..32 unique cases,
 * exact integer totals and truthful equality flags. Reject with coded CheckOutputError. */
export const parseCheckOutput: (stdout: string) => CheckOutput = () => { throw new Error('not implemented'); };
