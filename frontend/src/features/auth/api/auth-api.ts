import { baseApi } from '@/infrastructure/api/base-api';
import type { AuthUser } from '@/shared/types/user.types';
import type { AuthTokens, LoginRequest, OtpPurpose, RegisterRequest } from '../types/auth.types';

export const authApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    login: build.mutation<AuthTokens, LoginRequest>({
      query: (body) => ({ url: '/api/auth/login', method: 'POST', body }),
    }),
    register: build.mutation<unknown, RegisterRequest>({
      query: (body) => ({ url: '/api/auth/register', method: 'POST', body }),
    }),
    logout: build.mutation<unknown, { refreshToken: string }>({
      query: (body) => ({ url: '/api/auth/logout', method: 'POST', body }),
    }),
    getMe: build.query<AuthUser, void>({
      query: () => '/api/auth/me',
      providesTags: ['User'],
    }),
    getGoogleStatus: build.query<{ enabled: boolean }, void>({
      query: () => '/api/auth/google/status',
    }),
    sendOtp: build.mutation<unknown, { email: string; purpose: OtpPurpose }>({
      query: (body) => ({ url: '/api/auth/otp/send', method: 'POST', body }),
    }),
    verifyOtp: build.mutation<unknown, { email: string; purpose: OtpPurpose; code: string }>({
      query: (body) => ({ url: '/api/auth/otp/verify', method: 'POST', body }),
    }),
    promoteToCreator: build.mutation<AuthUser, void>({
      query: () => ({ url: '/api/auth/promote-to-creator', method: 'POST' }),
      invalidatesTags: ['User'],
    }),
  }),
});

export const {
  useLoginMutation, useLogoutMutation, useRegisterMutation, useGetMeQuery, useLazyGetMeQuery, useGetGoogleStatusQuery,
  useSendOtpMutation, useVerifyOtpMutation, usePromoteToCreatorMutation,
} = authApi;
