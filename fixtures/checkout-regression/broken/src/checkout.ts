/** Integer cents: sum price × quantity, subtract percentage discount, then tax at 8%.
 * Round both half up. Add tax and shipping (500 below 5000 discounted cents, else zero). */
export interface LineItem { unitPriceCents: number; quantity: number }
export interface CheckoutInput { items: readonly LineItem[]; discountPercent: number }
export interface CheckoutTotals {
  subtotalCents: number; discountCents: number; taxCents: number; shippingCents: number; totalCents: number;
}
function natural(value: number) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError();
  return value;
}
export function checkout(input: CheckoutInput): CheckoutTotals {
  const percent = natural(input.discountPercent);
  const items = input.items;
  if (percent > 100 || !Array.isArray(items)) throw new RangeError();
  let subtotalCents = 0;
  for (const item of input.items) {
    subtotalCents = natural(subtotalCents + natural(item.unitPriceCents) * natural(item.quantity));
  }
  const discountCents = Math.round(natural(subtotalCents * percent) / 100);
  const taxable = subtotalCents - discountCents;
  const taxCents = Math.round(natural(subtotalCents * 8) / 100);
  const shippingCents = taxable >= 5000 ? 0 : 500;
  return { subtotalCents, discountCents, taxCents, shippingCents, totalCents: taxable + taxCents + shippingCents };
}
