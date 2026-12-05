'use client';
import { useCallback, useMemo } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useToast } from '@/shared/components/feedback';
import { useAuth } from '@/features/auth';
import { isSaved } from '../utils/wishlist.utils';
import { useAddToWishlistMutation, useGetWishlistQuery, useRemoveFromWishlistMutation } from '../api/wishlist-api';

/** The signed-in user's wishlist. `toggleWishlist` adds or removes depending on the current state. */
export function useWishlist() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, isLoading, isUninitialized } = useGetWishlistQuery(undefined, { skip: !user });
  const [add] = useAddToWishlistMutation();
  const [remove] = useRemoveFromWishlistMutation();
  const wishlist = useMemo(() => (user ? data ?? [] : []), [user, data]);
  const inWishlist = (id: string) => isSaved(wishlist, id);

  const removeFromWishlist = useCallback(async (id: string) => {
    try { await remove(id).unwrap(); toast.info('Removed from wishlist'); } catch (e) { toast.error(getErrorMessage(e)); }
  }, [remove, toast]);

  const toggleWishlist = useCallback(async (id: string) => {
    if (!user) { window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`; return; }
    if (isSaved(wishlist, id)) return removeFromWishlist(id);
    try { await add(id).unwrap(); toast.success('Added to wishlist'); } catch (e) { toast.error(getErrorMessage(e)); }
  }, [user, wishlist, add, removeFromWishlist, toast]);

  return { wishlist, ready: !user || (!isLoading && !isUninitialized), count: wishlist.length, inWishlist, toggleWishlist, removeFromWishlist };
}
