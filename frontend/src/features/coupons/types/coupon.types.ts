export type CouponStatus = 'active' | 'disabled' | 'expired' | 'exhausted';

export interface Coupon {
  id: string;
  code: string;
  percentOff: number;
  courseId?: string | null;
  isActive: boolean;
  maxUses?: number | null;
  usedCount?: number;
  expiresAt?: string | null;
  [key: string]: any;
}

export interface CouponInput {
  code: string;
  percentOff: number;
  courseId?: string;
  maxUses?: number;
  expiresAt?: string;
}
