import { baseApi } from '@/infrastructure/api/base-api';
import type { CartItem } from '../types/cart.types';
export const cartApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getCart: build.query<CartItem[], void>({
      query: () => '/api/cart',
      providesTags: ['Cart'],
    }),
    addToCart: build.mutation<unknown, string>({
      query: (courseId) => ({ url: `/api/cart/${courseId}`, method: 'POST' }),
      invalidatesTags: ['Cart'],
    }),
    removeFromCart: build.mutation<unknown, string>({
      query: (courseId) => ({ url: `/api/cart/${courseId}`, method: 'DELETE' }),
      // optimistic: the row disappears immediately; rolled back if the request fails
      async onQueryStarted(courseId, { dispatch, queryFulfilled }) {
        const patch = dispatch(cartApi.util.updateQueryData('getCart', undefined, (draft) => draft.filter((c) => c.id !== courseId)));
        try { await queryFulfilled; } catch { patch.undo(); }
      },
      invalidatesTags: ['Cart'],
    }),
  }),
});

export const { useGetCartQuery, useAddToCartMutation, useRemoveFromCartMutation } = cartApi;
