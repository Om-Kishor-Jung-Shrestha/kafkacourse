import { hasPendingPayout, payoutTotals } from '../utils/payout.utils';

const p = (status: string, amountCents: number) => ({ id: status + amountCents, status, amountCents, requestedAt: '2026-01-01' });

describe('payout utils', () => {
  it('hasPendingPayout detects an open request', () => {
    expect(hasPendingPayout([p('PAID', 1), p('PENDING', 2)])).toBe(true);
    expect(hasPendingPayout([p('PAID', 1)])).toBe(false);
    expect(hasPendingPayout(undefined)).toBe(false);
  });
  it('payoutTotals separates paid from waiting and ignores rejected / failed', () => {
    expect(payoutTotals([p('PROCESSED', 1000), p('PAID', 500), p('PENDING', 300), p('FAILED', 999), p('REJECTED', 999)])).toEqual({ paidCents: 1500, pendingCents: 300, count: 5 });
    expect(payoutTotals(null)).toEqual({ paidCents: 0, pendingCents: 0, count: 0 });
  });
});
