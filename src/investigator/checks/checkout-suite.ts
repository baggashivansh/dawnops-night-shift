// Intentionally duplicate protocol helpers: the permission-restricted copy has no sibling imports.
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
  ['empty-cart-pays-shipping', [], 0, totals(0, 0, 0, 500, 500)],
  ['exact-free-shipping-threshold', [item(5000)], 0, totals(5000, 0, 400, 0, 5400)],
  ['one-cent-below-threshold', [item(4999)], 0, totals(4999, 0, 400, 500, 5899)],
  ['tax-rounds-up', [item(1999)], 0, totals(1999, 0, 160, 500, 2659)],
  ['tax-rounds-down', [item(1001)], 0, totals(1001, 0, 80, 500, 1581)],
  ['discount-rounds-half-up', [item(1005)], 10, totals(1005, 101, 72, 500, 1476)],
  ['full-discount', [item(2000)], 100, totals(2000, 2000, 0, 500, 500)],
  ['quantity-multiplication', [item(250, 4), item(100, 3)], 0, totals(1300, 0, 104, 500, 1904)],
  ['half-price-keeps-free-shipping', [item(12000)], 50, totals(12000, 6000, 480, 0, 6480)],
  ['discount-lands-on-threshold', [item(6250)], 20, totals(6250, 1250, 400, 0, 5400)],
  ['large-order', [item(100000, 5)], 0, totals(500000, 0, 40000, 0, 540000)],
  ['mixed-lines-with-discount', [item(333, 3), item(199)], 15, totals(1198, 180, 81, 500, 1599)],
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
  report(JSON.stringify({ schemaVersion: 1, checkId: 'checkout-suite-v1', cases }) + '\n');
  process.exitCode = cases.every(c => c.pass) ? 0 : 1;
} catch {
  fail('CHECK_FAILED\n');
  process.exitCode = 70;
}
