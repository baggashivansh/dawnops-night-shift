import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cp, readFile, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { TestContext } from 'node:test';
import type { Evidence, CheckOutput } from '../../../src/investigator/index.ts';
import { id, now, temp } from '../ledger/helpers.ts';

export const check = resolve('src/investigator/checks/checkout-total.ts');
export const fixtures = resolve('fixtures/checkout-regression');
export const hash = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
export const ctx = { runId: id, attempt: 1, blockCycles: 0 };
const amounts = (subtotalCents: number, discountCents: number, taxCents: number, shippingCents: number, totalCents: number) =>
  ({ subtotalCents, discountCents, taxCents, shippingCents, totalCents });
const vectors = [
  ['no-discount-free-shipping', amounts(5000, 0, 400, 0, 5400)],
  ['small-order-pays-shipping', amounts(1500, 0, 120, 500, 2120)],
  ['ten-percent-discount-tax-on-discounted-subtotal', amounts(10000, 1000, 720, 0, 9720), amounts(10000, 1000, 800, 0, 9800)],
  ['discount-drops-order-below-free-shipping', amounts(5500, 1100, 352, 500, 5252), amounts(5500, 1100, 440, 500, 5340)],
] as const;
export function output(broken: boolean): CheckOutput {
  return { schemaVersion: 1, checkId: 'checkout-total-v1', cases: vectors.map(([id, expected, wrong]) => ({
    id, expected, observed: broken && wrong ? wrong : expected, pass: !broken || !wrong,
  })) };
}
export async function config(t: TestContext, fixtureName = 'broken') {
  const root = await realpath(await temp(t));
  const fixturesRoot = join(root, 'fixtures');
  await cp(fixtures, fixturesRoot, { recursive: true });
  return { fixturesRoot, fixtureName, evidenceRoot: join(root, 'evidence'), now };
}
export const file = (root: string, runId = id) => join(root, runId, 'investigation.json');
export async function evidence(root: string, runId = id) {
  const data = JSON.parse(await readFile(file(root, runId), 'utf8')) as Evidence;
  assert.equal(data.factsSha256, hash(JSON.stringify(data.facts)));
  return data;
}
