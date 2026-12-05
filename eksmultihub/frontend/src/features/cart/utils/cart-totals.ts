import type { CartItem, CartSummary } from '../types/cart.types';

/** List-price total in cents (before coupons — the server's quote is the authority at checkout). */
export const cartSubtotal = (items: Pick<CartItem, 'priceCents'>[]): number => items.reduce((sum, c) => sum + c.priceCents, 0);

export function summarizeCart(items: Pick<CartItem, 'priceCents'>[]): CartSummary {
  const subtotalCents = cartSubtotal(items);
  return { count: items.length, subtotalCents, hasPaidItems: items.some((c) => c.priceCents > 0), allFree: items.length > 0 && subtotalCents === 0 };
}
