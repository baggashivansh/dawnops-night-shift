import { isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const item = (unitPriceCents: number, quantity = 1) => ({ unitPriceCents, quantity });
const totals = (subtotalCents: number, discountCents: number, taxCents: number, shippingCents: number, totalCents: number) =>
  ({ subtotalCents, discountCents, taxCents, shippingCents, totalCents });
const vectors = [
  ['no-discount-free-shipping', [item(1000, 2), item(3000)], 0, totals(5000, 0, 400, 0, 5400)],
  ['small-order-pays-shipping', [item(1500)], 0, totals(1500, 0, 120, 500, 2120)],
  ['ten-percent-discount-tax-on-discounted-subtotal', [item(10000)], 10, totals(10000, 1000, 720, 0, 9720)],
  ['discount-drops-order-below-free-shipping', [item(5500)], 20, totals(5500, 1100, 352, 500, 5252)],
] as const;

function snapshot(value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
  function field(key: string) {
    const n: unknown = (value as Record<string, unknown>)[key];
    if (typeof n !== 'number' || !Number.isSafeInteger(n)) throw new Error();
    return n;
  }
  return totals(field('subtotalCents'), field('discountCents'), field('taxCents'), field('shippingCents'), field('totalCents'));
}

const report = process.stdout.write.bind(process.stdout);
const fail = process.stderr.write.bind(process.stderr);
process.stdout.write = () => true;
process.stderr.write = () => true;
try {
  const dir = process.argv[2];
  if (!dir || !isAbsolute(dir)) throw new Error();
  const mod: unknown = await import(pathToFileURL(join(dir, 'src/checkout.ts')).href);
  if (!mod || typeof mod !== 'object' || !('checkout' in mod) || typeof mod.checkout !== 'function') throw new Error();
  const checkout = mod.checkout as (input: unknown) => unknown;
  const cases = vectors.map(([id, items, discountPercent, expected]) => {
    const observed = snapshot(checkout({ items, discountPercent }));
    return { id, expected, observed, pass: JSON.stringify(expected) === JSON.stringify(observed) };
  });
  report(JSON.stringify({ schemaVersion: 1, checkId: 'checkout-total-v1', cases }) + '\n');
  process.exitCode = cases.every(c => c.pass) ? 0 : 1;
} catch {
  fail('CHECK_FAILED\n');
  process.exitCode = 70;
}
