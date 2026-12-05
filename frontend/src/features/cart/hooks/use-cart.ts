'use client';
import { useCallback } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useToast } from '@/shared/components/feedback';
import { useAuth } from '@/features/auth';
import { useAddToCartMutation, useGetCartQuery, useRemoveFromCartMutation } from '../api/cart-api';

const loginRedirect = () => {
  window.location.href = `/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`;
};

/** The signed-in user's cart: items + add / remove. Signed-out visitors are sent to /login when they try to add. */
export function useCart() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, isLoading, isUninitialized } = useGetCartQuery(undefined, { skip: !user });
  const [add] = useAddToCartMutation();
  const [remove] = useRemoveFromCartMutation();
  const cart = user ? data ?? [] : [];

  const addToCart = useCallback(async (id: string): Promise<boolean> => {
    if (!user) { loginRedirect(); return false; }
    try { await add(id).unwrap(); return true; } catch (e) { toast.error(getErrorMessage(e)); return false; }
  }, [user, add, toast]);

  const removeFromCart = useCallback(async (id: string): Promise<boolean> => {
    try { await remove(id).unwrap(); return true; } catch (e) { toast.error(getErrorMessage(e)); return false; }
  }, [remove, toast]);

  return {
    cart,
    ready: !user || (!isLoading && !isUninitialized),
    count: cart.length,
    inCart: (id: string) => cart.some((c) => c.id === id),
    addToCart,
    removeFromCart,
  };
}
