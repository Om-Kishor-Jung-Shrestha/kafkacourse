export interface PaymentLike { status: string; amountCents: number }

/** Completed purchases only (refunded / failed orders don't count as "spent"). */
export const paidPayments = <T extends PaymentLike>(payments: T[] | null | undefined): T[] => (payments ?? []).filter((p) => p.status === 'COMPLETED');

export const totalSpent = (payments: PaymentLike[] | null | undefined): number => paidPayments(payments).reduce((sum, p) => sum + p.amountCents, 0);

/** "3 purchases • $59.97 spent" — the purchase-history subtitle. */
export function purchaseSummary(payments: PaymentLike[] | null | undefined, format: (cents: number) => string): string | undefined {
  if (!payments?.length) return undefined;
  const n = paidPayments(payments).length;
  return `${n} purchase${n === 1 ? '' : 's'} • ${format(totalSpent(payments))} spent`;
}

/** Discount as a share of the list price (0–1), for "saved 20%" badges. */
export const discountShare = (discountCents: number, listCents: number): number => (listCents > 0 ? discountCents / listCents : 0);
