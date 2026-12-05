'use client';
import { useEffect, useRef } from 'react';
import { baseApi } from '@/infrastructure/api/base-api';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { sessionLoaded } from '@/store/slices/auth.slice';
import { getCurrentUser, onAuthChange } from '../services/session.service';

/**
 * Mounted once in <Providers>. Keeps the store's `auth` slice in sync with browser storage (login, logout, another tab),
 * and clears the RTK Query cache whenever the signed-in user CHANGES — so one person's cart / orders are never shown to the next.
 */
export function AuthBootstrap() {
  const dispatch = useAppDispatch();
  const ready = useAppSelector((s) => s.auth.ready);
  const userId = useAppSelector((s) => s.auth.user?.id ?? null);
  const previous = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const sync = () => dispatch(sessionLoaded(getCurrentUser()));
    sync();
    return onAuthChange(sync);
  }, [dispatch]);

  useEffect(() => {
    if (!ready) return;
    if (previous.current !== undefined && previous.current !== userId) dispatch(baseApi.util.resetApiState());
    previous.current = userId;
  }, [ready, userId, dispatch]);

  return null;
}
