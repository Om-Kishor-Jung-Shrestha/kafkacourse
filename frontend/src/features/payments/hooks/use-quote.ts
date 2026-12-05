'use client';
import { useEffect, useState } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useLazyGetQuoteQuery } from '../api/payment-api';
import type { Quote } from '../types/payment.types';

/**
 * Live price for a basket with an optional coupon. If the coupon is not valid for this basket the quote silently falls back
 * to the undiscounted price and `couponError` says why — the shopper still sees a price.
 */
export function useBasketQuote(courseIds: string[], coupon?: string) {
  const [fetchQuote] = useLazyGetQuoteQuery();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [couponError, setCouponError] = useState('');
  const [loading, setLoading] = useState(false);
  const key = courseIds.join(',');

  useEffect(() => {
    if (courseIds.length === 0) { setQuote(null); setCouponError(''); return; }
    let cancelled = false;
    setLoading(true);
    (async () => {
      try {
        setQuote(await fetchQuote({ courseIds, couponCode: coupon }).unwrap()); setCouponError('');
      } catch (e) {
        if (cancelled) return;
        if (coupon) {
          setCouponError(getErrorMessage(e));
          try { setQuote(await fetchQuote({ courseIds }).unwrap()); } catch { setQuote(null); }
        } else setQuote(null);
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, coupon, fetchQuote]);

  return { quote, couponError, loading };
}
