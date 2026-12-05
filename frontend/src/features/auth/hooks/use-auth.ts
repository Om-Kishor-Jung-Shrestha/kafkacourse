import { useAppSelector } from '@/store/hooks';

/** Reactive current user from the store. `ready` is false until browser storage has been read (avoids a logged-out flash). */
export function useAuth() {
  const user = useAppSelector((s) => s.auth.user);
  const ready = useAppSelector((s) => s.auth.ready);
  return { user, ready };
}
