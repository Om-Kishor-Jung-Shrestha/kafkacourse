'use client';
import { useCallback } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useToast } from '@/shared/components/feedback';
import { useGetMyPayoutsQuery, useRequestPayoutMutation } from '../api/payout-api';
import { hasPendingPayout, payoutTotals } from '../utils/payout.utils';

/** The creator's payouts plus a `request()` action that toasts the result. */
export function usePayoutRequest() {
  const toast = useToast();
  const query = useGetMyPayoutsQuery();
  const [requestPayout, { isLoading: requesting }] = useRequestPayoutMutation();
  const request = useCallback(async () => {
    try { await requestPayout().unwrap(); toast.success('Payout requested'); } catch (e) { toast.error(getErrorMessage(e)); }
  }, [requestPayout, toast]);
  const payouts = query.data ?? [];
  return { ...query, payouts, requesting, request, hasPending: hasPendingPayout(payouts), totals: payoutTotals(payouts) };
}
