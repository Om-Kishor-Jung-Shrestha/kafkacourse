import { baseApi } from '@/infrastructure/api/base-api';
import type { Payout } from '../types/payout.types';

export const payoutApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getMyPayouts: build.query<Payout[], void>({ query: () => '/api/payouts/me', providesTags: ['Payout'] }),
    requestPayout: build.mutation<unknown, void>({
      query: () => ({ url: '/api/payouts/request', method: 'POST', body: {} }),
      invalidatesTags: ['Payout', 'Analytics'],
    }),
  }),
});

export const { useGetMyPayoutsQuery, useRequestPayoutMutation } = payoutApi;
