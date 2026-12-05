'use client';
import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export const CREATOR_TABS = ['courses', 'sales', 'payouts'] as const;
export type CreatorTab = (typeof CREATOR_TABS)[number];

export const parseCreatorTab = (value: string | null | undefined): CreatorTab => ((CREATOR_TABS as readonly string[]).includes(value ?? '') ? (value as CreatorTab) : 'courses');

/** The active dashboard tab lives in the URL (?tab=sales): shareable and back-button friendly, switched by client-side navigation (no reload). */
export function useCreatorTab() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const tab = parseCreatorTab(sp.get('tab'));
  const setTab = useCallback((next: CreatorTab) => {
    const p = new URLSearchParams(sp.toString());
    p.set('tab', next);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }, [router, pathname, sp]);
  return { tab, setTab };
}
