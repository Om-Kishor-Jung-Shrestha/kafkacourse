import { baseApi } from '@/infrastructure/api/base-api';
import type { CheckoutResult, Quote } from '../types/payment.types';

export const paymentApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** Server-side price quote for a basket + optional coupon (the server is the only source of truth for prices). */
    getPaymentConfig: build.query<{ stripeConfigured: boolean }, void>({ query: () => '/api/payments/config' }),
    /** Creates an order: `stripe` mode returns a hosted checkout URL; `mock` mode (no Stripe keys) is completed immediately. */
    checkout: build.mutation<CheckoutResult, { courseIds: string[]; couponCode?: string }>({
      query: (body) => ({ url: '/api/payments/checkout', method: 'POST', body }),
    }),
    /** Dev/mock only: stands in for Stripe's webhook. */
    completeMockPayment: build.mutation<unknown, string>({
      query: (sessionId) => ({ url: `/api/payments/complete/${sessionId}`, method: 'POST' }),
      invalidatesTags: ['Cart', 'Enrollment', 'Order', 'Wishlist'],
    }),
    getOrder: build.query<any, string>({
      query: (orderId) => `/api/payments/orders/${orderId}`,
      providesTags: (_r, _e, id) => [{ type: 'Order', id }],
    }),
    /** Success page: asks the server to verify the order's Stripe session (works without a webhook), then the order refetches. */
    confirmOrder: build.mutation<{ status: string; confirmed: boolean }, string>({
      query: (orderId) => ({ url: `/api/payments/orders/${orderId}/confirm`, method: 'POST' }),
      // Only refetch when something actually changed — an "not paid yet" answer must not trigger a refetch loop on the success page.
      async onQueryStarted(_orderId, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          if (data.confirmed) dispatch(paymentApi.util.invalidateTags(['Order', 'Enrollment', 'Cart', 'Wishlist']));
        } catch { /* the page keeps polling and retries */ }
      },
    }),
    getMyPayments: build.query<any[], void>({
      query: () => '/api/payments/me',
      providesTags: ['Order'],
    }),
    refundPayment: build.mutation<unknown, string>({
      query: (id) => ({ url: `/api/payments/${id}/refund`, method: 'POST' }),
      invalidatesTags: ['Order', 'Enrollment'],
    }),
    getQuote: build.query<Quote, { courseIds: string[]; couponCode?: string }>({
      query: ({ courseIds, couponCode }) => ({ url: '/api/payments/quote', method: 'POST', body: { courseIds, couponCode: couponCode || undefined } }),
    }),
  }),
});

export const {
  useGetPaymentConfigQuery, useCheckoutMutation, useCompleteMockPaymentMutation, useConfirmOrderMutation, useGetOrderQuery, useGetMyPaymentsQuery,
  useRefundPaymentMutation, useGetQuoteQuery, useLazyGetQuoteQuery,
} = paymentApi;
