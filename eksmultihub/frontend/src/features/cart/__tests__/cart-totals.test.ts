import { cartSubtotal, summarizeCart } from '../utils/cart-totals';

describe('cart totals', () => {
  it('cartSubtotal sums list prices', () => { expect(cartSubtotal([{ priceCents: 1000 }, { priceCents: 250 }])).toBe(1250); expect(cartSubtotal([])).toBe(0); });
  it('summarizeCart flags paid and all-free carts', () => {
    expect(summarizeCart([{ priceCents: 0 }, { priceCents: 500 }])).toEqual({ count: 2, subtotalCents: 500, hasPaidItems: true, allFree: false });
    expect(summarizeCart([{ priceCents: 0 }])).toEqual({ count: 1, subtotalCents: 0, hasPaidItems: false, allFree: true });
    expect(summarizeCart([])).toEqual({ count: 0, subtotalCents: 0, hasPaidItems: false, allFree: false });
  });
});
