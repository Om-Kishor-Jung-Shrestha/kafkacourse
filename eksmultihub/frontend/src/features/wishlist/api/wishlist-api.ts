import { baseApi } from '@/infrastructure/api/base-api';
import type { WishlistItem } from '../types/wishlist.types';
export const wishlistApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getWishlist: build.query<WishlistItem[], void>({
      query: () => '/api/wishlist',
      providesTags: ['Wishlist'],
    }),
    addToWishlist: build.mutation<unknown, string>({
      query: (courseId) => ({ url: `/api/wishlist/${courseId}`, method: 'POST' }),
      invalidatesTags: ['Wishlist'],
    }),
    removeFromWishlist: build.mutation<unknown, string>({
      query: (courseId) => ({ url: `/api/wishlist/${courseId}`, method: 'DELETE' }),
      async onQueryStarted(courseId, { dispatch, queryFulfilled }) {
        const patch = dispatch(wishlistApi.util.updateQueryData('getWishlist', undefined, (draft) => draft.filter((c) => c.id !== courseId)));
        try { await queryFulfilled; } catch { patch.undo(); }
      },
      invalidatesTags: ['Wishlist'],
    }),
  }),
});

export const { useGetWishlistQuery, useAddToWishlistMutation, useRemoveFromWishlistMutation } = wishlistApi;
