'use client';
import { useCallback, useEffect } from 'react';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { couponChanged, persistCoupon, readStoredCoupon } from '@/store/slices/checkout.slice';

/** The coupon the shopper applied; kept in the store and mirrored to sessionStorage so it survives cart → checkout. */
export function useCoupon() {
  const dispatch = useAppDispatch();
  const coupon = useAppSelector((s) => s.checkout.coupon);
  const setCoupon = useCallback((code: string) => { dispatch(couponChanged(code)); persistCoupon(code); }, [dispatch]);
  return { coupon, setCoupon };
}

/** Mounted once in <Providers>: restores the coupon from sessionStorage after a full page load. */
export function useHydrateCoupon() {
  const dispatch = useAppDispatch();
  useEffect(() => { const c = readStoredCoupon(); if (c) dispatch(couponChanged(c)); }, [dispatch]);
}
