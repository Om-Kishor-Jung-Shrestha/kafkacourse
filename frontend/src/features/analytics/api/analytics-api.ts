import { baseApi } from '@/infrastructure/api/base-api';
import type { AdminAnalytics, CreatorAnalytics, CreatorSales } from '../types/analytics.types';

export const analyticsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getCreatorAnalytics: build.query<CreatorAnalytics, void>({ query: () => '/api/analytics/creator', providesTags: ['Analytics'] }),
    getCreatorSales: build.query<CreatorSales, void>({ query: () => '/api/analytics/creator/sales', providesTags: ['Analytics', 'Order'] }),
    getAdminAnalytics: build.query<AdminAnalytics, void>({ query: () => '/api/analytics/admin', providesTags: ['Analytics'] }),
  }),
});

export const { useGetCreatorAnalyticsQuery, useGetCreatorSalesQuery, useGetAdminAnalyticsQuery } = analyticsApi;
