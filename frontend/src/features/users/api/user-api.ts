import { baseApi } from '@/infrastructure/api/base-api';
import { AuthTokens } from '@/features/auth';
import type { AuthUser } from '@/shared/types/user.types';
import type { SocialState } from '../types/social.types';

export const userApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getSocial: build.query<SocialState, void>({
      query: () => '/api/auth/social',
      providesTags: ['User'],
    }),
    updateProfile: build.mutation<AuthUser, { firstName: string; lastName: string }>({
      query: (body) => ({ url: '/api/auth/profile', method: 'PATCH', body }),
      invalidatesTags: ['User'],
    }),
    /** Accounts that already have a local password: verifies the current one. */
    changePassword: build.mutation<AuthTokens, { currentPassword: string; newPassword: string }>({
      query: (body) => ({ url: '/api/auth/password', method: 'PATCH', body }),
      invalidatesTags: ['User'],
    }),
    /** OAuth-only accounts (no local password yet): no current password is sent or asked for. */
    setPassword: build.mutation<AuthTokens, { newPassword: string; confirmPassword: string }>({
      query: (body) => ({ url: '/api/auth/password/set', method: 'POST', body }),
      invalidatesTags: ['User'],
    }),
    createGoogleLinkToken: build.mutation<{ linkToken: string }, void>({
      query: () => ({ url: '/api/auth/google/link-token', method: 'POST' }),
    }),
    unlinkGoogle: build.mutation<AuthUser, void>({
      query: () => ({ url: '/api/auth/google', method: 'DELETE' }),
      invalidatesTags: ['User'],
    }),
  }),
});

export const { useGetSocialQuery, useUpdateProfileMutation, useChangePasswordMutation, useSetPasswordMutation, useCreateGoogleLinkTokenMutation, useUnlinkGoogleMutation } = userApi;
