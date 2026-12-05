import { createApi, fetchBaseQuery, type BaseQueryFn, type FetchArgs, type FetchBaseQueryError } from '@reduxjs/toolkit/query/react';
import { API_URL } from './api-url';
import { API_TAGS } from './api-tags';
import { refreshSession } from './refresh-session';
import { clearSession, getAccessToken } from './token-storage';

/**
 * Bearer-token authentication (the API issues JWTs, not cookies), so `credentials: 'include'` is intentionally not used.
 * The token is read at request time from storage, which keeps every tab and the refresh flow in sync.
 */
const rawBaseQuery = fetchBaseQuery({
  baseUrl: API_URL,
  prepareHeaders: (headers) => {
    const token = getAccessToken();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  },
});

const urlOf = (args: string | FetchArgs) => (typeof args === 'string' ? args : args.url);
/** A 401 from these means "wrong credentials / bad token", not "expired session" — never try to refresh for them. */
const NO_REFRESH = ['/api/auth/login', '/api/auth/register', '/api/auth/refresh'];

/** On a 401 (expired access token) refresh once and retry; if the refresh is rejected, sign out and go to /login. */
const baseQueryWithReauth: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (args, api, extra) => {
  const sentWith = getAccessToken();
  let result = await rawBaseQuery(args, api, extra);
  if (result.error?.status === 401 && sentWith && !NO_REFRESH.includes(urlOf(args))) {
    // Another request may have refreshed while this one was in flight: then the stored token differs from the one we sent.
    const current = getAccessToken();
    const alreadyRefreshed = !!current && current !== sentWith;
    if (alreadyRefreshed || (await refreshSession())) {
      result = await rawBaseQuery(args, api, extra);
    } else {
      clearSession();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      }
    }
  }
  return result;
};

/** The ONE RTK Query API. It only holds shared configuration; every feature injects its own endpoints (see each feature's api folder). */
export const baseApi = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: [...API_TAGS],
  endpoints: () => ({}),
});
