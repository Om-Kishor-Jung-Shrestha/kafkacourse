import { discountShare, paidPayments, purchaseSummary, totalSpent } from '../utils/order.utils';

const pay = (status: string, amountCents: number) => ({ status, amountCents });
const list = [pay('COMPLETED', 1000), pay('COMPLETED', 500), pay('REFUNDED', 700), pay('FAILED', 200)];
const fmt = (c: number) => `$${(c / 100).toFixed(2)}`;

describe('order utils', () => {
  it('only COMPLETED payments count', () => { expect(paidPayments(list)).toHaveLength(2); expect(totalSpent(list)).toBe(1500); });
  it('purchaseSummary pluralises and is undefined without payments', () => {
    expect(purchaseSummary(list, fmt)).toBe('2 purchases • $15.00 spent');
    expect(purchaseSummary([pay('COMPLETED', 100)], fmt)).toBe('1 purchase • $1.00 spent');
    expect(purchaseSummary([], fmt)).toBeUndefined();
    expect(purchaseSummary(undefined, fmt)).toBeUndefined();
  });
  it('discountShare is 0–1 and safe for a free course', () => { expect(discountShare(200, 1000)).toBe(0.2); expect(discountShare(0, 0)).toBe(0); });
});
