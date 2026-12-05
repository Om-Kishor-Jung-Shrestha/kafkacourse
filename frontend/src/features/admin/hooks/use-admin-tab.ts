'use client';
import { useCallback } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

export const ADMIN_TABS = ['overview', 'courses', 'users', 'payouts', 'storage'] as const;
export type AdminTab = (typeof ADMIN_TABS)[number];
export const parseAdminTab = (v: string | null | undefined): AdminTab => ((ADMIN_TABS as readonly string[]).includes(v ?? '') ? (v as AdminTab) : 'overview');

/** The active admin tab lives in the URL (/admin?tab=users) — the sidebar links to it, and tabs switch without a reload. */
export function useAdminTab() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const tab = parseAdminTab(sp.get('tab'));
  const setTab = useCallback((next: AdminTab) => {
    const p = new URLSearchParams(sp.toString());
    p.set('tab', next);
    router.replace(`${pathname}?${p.toString()}`, { scroll: false });
  }, [router, pathname, sp]);
  return { tab, setTab };
}
