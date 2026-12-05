'use client';
import { useSyncExternalStore } from 'react';

const subscribe = () => () => {};

/**
 * `false` during server rendering and the first client render, `true` once React has hydrated in the browser.
 * Used to keep submit / action buttons disabled until their handlers exist: before hydration a native form submit would reload the
 * page (as a GET, putting field values — even a password — into the URL) and a click would silently do nothing.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribe, () => true, () => false);
}
