'use client';
import { useAuth } from '@/features/auth';
import { useGetUnreadCountQuery } from '../api/notification-api';

/** Unread notification count for the header bell and sidebar badge. Refreshes every minute while signed in. */
export function useUnreadCount(): number {
  const { user } = useAuth();
  const { data } = useGetUnreadCountQuery(undefined, { skip: !user, pollingInterval: 60_000 });
  return user ? data?.count ?? 0 : 0;
}
