'use client';
import { usePathname } from 'next/navigation';
import { isDashboardPath } from '../utils/dashboard-paths';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/** Signed-in dashboard areas render their own sidebar shell (below the header) and skip the marketing footer. */
export function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <>
      <SiteHeader />
      <main className="flex-1">{children}</main>
      {!isDashboardPath(pathname) && <SiteFooter />}
    </>
  );
}
