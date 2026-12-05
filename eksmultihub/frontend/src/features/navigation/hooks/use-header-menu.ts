'use client';
import { useCallback, useRef, useState } from 'react';
import { useClickOutside } from '@/shared/hooks/use-click-outside';
import type { HeaderMenuId } from '../types/navigation.types';

/** Which header dropdown is open. Opening one closes the others; a press outside `containerRef` closes it. */
export function useHeaderMenu() {
  const [menu, setMenu] = useState<HeaderMenuId>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setMenu(null), []);
  useClickOutside(containerRef, close);
  const toggle = useCallback((id: Exclude<HeaderMenuId, null>) => setMenu((m) => (m === id ? null : id)), []);
  return { menu, toggle, close, containerRef, isOpen: (id: Exclude<HeaderMenuId, null>) => menu === id };
}
