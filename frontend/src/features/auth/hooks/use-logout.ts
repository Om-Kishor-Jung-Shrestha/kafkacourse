'use client';
import { useCallback } from 'react';
import { useLogoutMutation } from '../api/auth-api';
import { clearSession, getRefreshToken } from '../services/session.service';

/** Revokes the refresh token on the server (best effort), clears the local session, then returns to the home page. */
export function useLogout() {
  const [logout] = useLogoutMutation();
  return useCallback(async () => {
    const refreshToken = getRefreshToken();
    if (refreshToken) await logout({ refreshToken }).unwrap().catch(() => undefined);
    clearSession();
    window.location.href = '/';
  }, [logout]);
}
