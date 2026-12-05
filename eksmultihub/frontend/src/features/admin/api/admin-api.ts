import { baseApi } from '@/infrastructure/api/base-api';
import type { AdminUser, PayoutDecision, StorageStatus } from '../types/admin.types';

export const adminApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getAdminUsers: build.query<AdminUser[], void>({ query: () => '/api/admin/users', providesTags: ['AdminUsers'] }),
    suspendUser: build.mutation<unknown, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ url: `/api/admin/users/${id}/suspend`, method: 'PATCH', body: { reason } }),
      invalidatesTags: ['AdminUsers'],
    }),
    banUser: build.mutation<unknown, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ url: `/api/admin/users/${id}/ban`, method: 'PATCH', body: { reason } }),
      invalidatesTags: ['AdminUsers'],
    }),
    reactivateUser: build.mutation<unknown, string>({
      query: (id) => ({ url: `/api/admin/users/${id}/reactivate`, method: 'PATCH' }),
      invalidatesTags: ['AdminUsers'],
    }),

    getAdminPayouts: build.query<any[], void>({ query: () => '/api/payouts', providesTags: ['Payout'] }),
    processPayout: build.mutation<unknown, { id: string; status: PayoutDecision; adminNotes?: string }>({
      query: ({ id, ...body }) => ({ url: `/api/payouts/${id}/process`, method: 'PATCH', body }),
      invalidatesTags: ['Payout', 'Analytics'],
    }),

    getStorageStatus: build.query<StorageStatus, void>({ query: () => '/api/admin/storage', providesTags: ['Storage'] }),
    setStorageProvider: build.mutation<unknown, string>({
      query: (provider) => ({ url: '/api/admin/storage', method: 'PATCH', body: { provider } }),
      invalidatesTags: ['Storage'],
    }),
    getSuperAdminSettings: build.query<{ commissionPercent: number; [k: string]: any }, void>({ query: () => '/api/superadmin/storage', providesTags: ['Storage'] }),
    setCommission: build.mutation<unknown, number>({
      query: (commissionPercent) => ({ url: '/api/superadmin/commission', method: 'PATCH', body: { commissionPercent } }),
      invalidatesTags: ['Storage', 'Analytics'],
    }),
  }),
});

export const {
  useGetAdminUsersQuery, useSuspendUserMutation, useBanUserMutation, useReactivateUserMutation,
  useGetAdminPayoutsQuery, useProcessPayoutMutation,
  useGetStorageStatusQuery, useSetStorageProviderMutation, useGetSuperAdminSettingsQuery, useSetCommissionMutation,
} = adminApi;
