import { couponShareLink, couponStatus, discountLabel, normalizeCouponCode, toCouponInput, usageLabel } from '../utils/coupon.utils';

const now = new Date('2026-06-01T00:00:00Z');

describe('couponStatus', () => {
  it('is active for an enabled, unexpired, unused coupon', () => expect(couponStatus({ isActive: true }, now)).toBe('active'));
  it('disabled wins over expired', () => expect(couponStatus({ isActive: false, expiresAt: '2020-01-01' }, now)).toBe('disabled'));
  it('expired / exhausted', () => {
    expect(couponStatus({ isActive: true, expiresAt: '2026-05-31T00:00:00Z' }, now)).toBe('expired');
    expect(couponStatus({ isActive: true, maxUses: 5, usedCount: 5 }, now)).toBe('exhausted');
    expect(couponStatus({ isActive: true, maxUses: 5, usedCount: 4 }, now)).toBe('active');
  });
});

describe('coupon helpers', () => {
  it('normalizeCouponCode trims and upper-cases', () => expect(normalizeCouponCode('  save20 ')).toBe('SAVE20'));
  it('discountLabel / usageLabel', () => {
    expect(discountLabel(25)).toBe('25% off');
    expect(usageLabel({ maxUses: 10, usedCount: 3 })).toBe('3 / 10 used');
    expect(usageLabel({ maxUses: null, usedCount: 3 })).toBe('3 used');
  });
  it('couponShareLink targets the course page, or falls back to the bare code', () => {
    expect(couponShareLink('https://x.test', 'react-101', 'SAVE 20')).toBe('https://x.test/courses/react-101?couponCode=SAVE%2020');
    expect(couponShareLink('https://x.test', undefined, 'SAVE20')).toBe('SAVE20');
  });
  it('toCouponInput converts the form strings to an API payload', () => {
    expect(toCouponInput({ code: ' ab1 ', percentOff: '20', courseId: '', maxUses: '', expiresAt: '' })).toEqual({ code: 'AB1', percentOff: 20, courseId: undefined, maxUses: undefined, expiresAt: undefined });
    const full = toCouponInput({ code: 'X', percentOff: '5', courseId: 'c1', maxUses: '10', expiresAt: '2026-12-31' });
    expect(full).toMatchObject({ courseId: 'c1', maxUses: 10 });
    expect(full.expiresAt).toMatch(/^2026-12-31T|^2027-01-01T/); // end-of-day in the local zone, serialised as UTC
  });
});
