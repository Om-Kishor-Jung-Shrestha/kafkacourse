import { baseApi } from '@/infrastructure/api/base-api';

export const couponApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getMyCoupons: build.query<any[], void>({ query: () => '/api/coupons/mine', providesTags: ['Coupon'] }),
    createCoupon: build.mutation<unknown, Record<string, unknown>>({
      query: (body) => ({ url: '/api/coupons', method: 'POST', body }),
      invalidatesTags: ['Coupon'],
    }),
    updateCoupon: build.mutation<unknown, { id: string; isActive: boolean }>({
      query: ({ id, ...body }) => ({ url: `/api/coupons/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['Coupon'],
    }),
    deleteCoupon: build.mutation<unknown, string>({
      query: (id) => ({ url: `/api/coupons/${id}`, method: 'DELETE' }),
      invalidatesTags: ['Coupon'],
    }),
  }),
});

export const { useGetMyCouponsQuery, useCreateCouponMutation, useUpdateCouponMutation, useDeleteCouponMutation } = couponApi;
