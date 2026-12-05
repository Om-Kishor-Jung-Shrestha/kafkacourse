'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from './use-auth';

/** Redirects to /login (remembering where to come back to) when logged out. SUPERADMIN passes every role check. */
export function useRequireAuth(roles?: string[]) {
  const { user, ready } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!ready) return;
    if (!user) router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [ready, user, router]);
  const allowed = !!user && (!roles || user.role === 'SUPERADMIN' || roles.includes(user.role));
  return { user, ready, allowed, loading: !ready || !user };
}
