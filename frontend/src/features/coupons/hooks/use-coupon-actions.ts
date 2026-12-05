'use client';
import { useCallback } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useToast } from '@/shared/components/feedback';
import { firstError } from '@/shared/lib/validators';
import { useCreateCouponMutation, useDeleteCouponMutation, useUpdateCouponMutation } from '../api/coupon-api';
import { CouponSchema } from '../schemas/coupon.schema';
import type { Coupon, CouponInput } from '../types/coupon.types';

/** Create (validated) / enable-disable / delete coupons, with toasts. Each action resolves true on success. */
export function useCouponActions() {
  const toast = useToast();
  const [createCoupon, { isLoading: creating }] = useCreateCouponMutation();
  const [updateCoupon] = useUpdateCouponMutation();
  const [deleteCoupon] = useDeleteCouponMutation();

  const create = useCallback(async (input: CouponInput): Promise<boolean> => {
    const problem = await firstError(CouponSchema, input as unknown as Record<string, unknown>);
    if (problem) { toast.error(problem); return false; }
    try { await createCoupon(input as unknown as Record<string, unknown>).unwrap(); toast.success('Coupon created'); return true; } catch (e) { toast.error(getErrorMessage(e)); return false; }
  }, [createCoupon, toast]);

  const toggle = useCallback(async (c: Pick<Coupon, 'id' | 'isActive'>) => {
    try { await updateCoupon({ id: c.id, isActive: !c.isActive }).unwrap(); } catch (e) { toast.error(getErrorMessage(e)); }
  }, [updateCoupon, toast]);

  const remove = useCallback(async (c: Pick<Coupon, 'id'>) => {
    try { await deleteCoupon(c.id).unwrap(); } catch (e) { toast.error(getErrorMessage(e)); }
  }, [deleteCoupon, toast]);

  return { create, toggle, remove, creating };
}
