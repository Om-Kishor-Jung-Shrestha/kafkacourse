'use client';
import { useEffect } from 'react';

/**
 * Sets `data-hydrated="true"` on <html> once the app's event handlers are attached. Browser tests wait for it before interacting
 * (observable application state, instead of sleeps), and it doubles as a cheap production health signal.
 */
export function HydrationMarker() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = 'true';
  }, []);
  return null;
}
