import type { Coupon, CouponStatus } from '../types/coupon.types';

/** Codes are stored upper-case without surrounding spaces. */
export const normalizeCouponCode = (raw: string): string => raw.trim().toUpperCase();

/** Why a coupon can (not) be used right now. Order matters: a disabled coupon is "disabled" even if it also expired. */
export function couponStatus(c: Pick<Coupon, 'isActive' | 'expiresAt' | 'maxUses' | 'usedCount'>, now = new Date()): CouponStatus {
  if (!c.isActive) return 'disabled';
  if (c.expiresAt && new Date(c.expiresAt) < now) return 'expired';
  if (c.maxUses != null && (c.usedCount ?? 0) >= c.maxUses) return 'exhausted';
  return 'active';
}

export const discountLabel = (percentOff: number): string => `${percentOff}% off`;

/** Shareable link that applies the coupon on a course page, or just the code for a platform-wide coupon. */
export function couponShareLink(origin: string, courseSlug: string | undefined, code: string): string {
  return courseSlug ? `${origin}/courses/${courseSlug}?couponCode=${encodeURIComponent(code)}` : code;
}

/** "3 / 10 used" or "3 used" for unlimited coupons. */
export const usageLabel = (c: Pick<Coupon, 'maxUses' | 'usedCount'>): string => (c.maxUses != null ? `${c.usedCount ?? 0} / ${c.maxUses} used` : `${c.usedCount ?? 0} used`);

/** Builds the API payload from the create-coupon form's string fields. */
export function toCouponInput(form: { code: string; percentOff: string; courseId: string; maxUses: string; expiresAt: string }) {
  return {
    code: normalizeCouponCode(form.code),
    percentOff: Number(form.percentOff),
    courseId: form.courseId || undefined,
    maxUses: form.maxUses ? Number(form.maxUses) : undefined,
    expiresAt: form.expiresAt ? new Date(`${form.expiresAt}T23:59:59`).toISOString() : undefined,
  };
}
