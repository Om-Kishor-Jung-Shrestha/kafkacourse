import type { Payout } from '../types/payout.types';

/** A creator can have only one open request at a time. */
export const hasPendingPayout = (payouts: Payout[] | null | undefined): boolean => (payouts ?? []).some((p) => p.status === 'PENDING');

export interface PayoutTotals { paidCents: number; pendingCents: number; count: number }

/** Money already paid out vs. still waiting for an admin decision. Rejected / failed requests count for neither. */
export function payoutTotals(payouts: Payout[] | null | undefined): PayoutTotals {
  const list = payouts ?? [];
  return {
    paidCents: list.filter((p) => p.status === 'PROCESSED' || p.status === 'PAID').reduce((a, p) => a + p.amountCents, 0),
    pendingCents: list.filter((p) => p.status === 'PENDING').reduce((a, p) => a + p.amountCents, 0),
    count: list.length,
  };
}
