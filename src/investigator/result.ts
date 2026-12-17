export interface Totals {
  subtotalCents: number; discountCents: number; taxCents: number; shippingCents: number; totalCents: number;
}
export interface CheckCase { id: string; expected: Totals; observed: Totals; pass: boolean }
export interface CheckOutput { schemaVersion: 1; checkId: string; cases: readonly CheckCase[] }
export class CheckOutputError extends Error { readonly code = 'INVALID_CHECK_OUTPUT' }

const fields = ['subtotalCents', 'discountCents', 'taxCents', 'shippingCents', 'totalCents'] as const;
function exact(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function totals(value: unknown): value is Totals {
  return exact(value, fields) && fields.every(key => Number.isSafeInteger(value[key]));
}
function validId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(value);
}
function parseCase(value: unknown): CheckCase {
  if (!exact(value, ['id', 'expected', 'observed', 'pass'])) throw new CheckOutputError();
  const { id, expected, observed, pass } = value;
  if (!validId(id) || !totals(expected) || !totals(observed)
    || pass !== fields.every(key => expected[key] === observed[key])) throw new CheckOutputError();
  return { id, expected, observed, pass };
}

/** Require exact compact v1 JSON plus LF, <=8192 bytes, valid IDs, 1..32 unique cases,
 * exact integer totals and truthful equality flags. Reject with coded CheckOutputError. */
export function parseCheckOutput(stdout: string): CheckOutput {
  if (Buffer.byteLength(stdout) > 8192) throw new CheckOutputError();
  let value: unknown;
  try {
    value = JSON.parse(stdout);
    if (JSON.stringify(value) + '\n' !== stdout) throw new CheckOutputError();
  } catch { throw new CheckOutputError(); }
  if (!exact(value, ['schemaVersion', 'checkId', 'cases']) || value.schemaVersion !== 1
    || !validId(value.checkId) || !Array.isArray(value.cases) || !value.cases.length || value.cases.length > 32) {
    throw new CheckOutputError();
  }
  const cases = value.cases.map(parseCase);
  if (new Set(cases.map(c => c.id)).size !== cases.length) throw new CheckOutputError();
  return { schemaVersion: 1, checkId: value.checkId, cases };
}
