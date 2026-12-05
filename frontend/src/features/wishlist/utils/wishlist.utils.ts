import type { WishlistItem } from '../types/wishlist.types';

export const isSaved = (items: Pick<WishlistItem, 'id'>[], courseId: string): boolean => items.some((c) => c.id === courseId);

/** Saved courses that are free right now — handy for a "start learning today" nudge. */
export const freeItems = (items: WishlistItem[]): WishlistItem[] => items.filter((c) => c.priceCents === 0);

/** Sum of list prices still to buy (cents). */
export const wishlistValue = (items: Pick<WishlistItem, 'priceCents'>[]): number => items.reduce((sum, c) => sum + c.priceCents, 0);
