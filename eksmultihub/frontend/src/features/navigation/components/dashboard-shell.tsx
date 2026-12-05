'use client';
import { Suspense, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { useRequireAuth } from '@/features/auth';
import { PageSpinner } from '@/shared/components/feedback';
import { Icon } from '@/shared/components/ui';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { setDashboardMenuOpen } from '@/store/slices/ui.slice';
import { DashboardSidebar } from './dashboard-sidebar';

/**
 * App shell for every signed-in area (learner dashboard, creator studio, admin, super admin): a persistent, role-aware
 * sidebar + content column rendered BELOW the global header (see AppChrome), which stays visible here.
 */
export function DashboardShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useRequireAuth();
  const dispatch = useAppDispatch();
  const open = useAppSelector((s) => s.ui.dashboardMenuOpen);
  const pathname = usePathname();
  useEffect(() => { dispatch(setDashboardMenuOpen(false)); }, [pathname, dispatch]);

  if (loading || !user) return <PageSpinner />;

  return (
    <div className="min-h-[calc(100vh-72px)] bg-surface lg:flex">
      <aside className="hidden lg:block w-[260px] shrink-0 border-r border-border sticky top-[72px] h-[calc(100vh-72px)]">
        <Suspense fallback={null}><DashboardSidebar user={user} /></Suspense>
      </aside>

      <div className="lg:hidden sticky top-[72px] z-40 bg-white border-b border-border h-12 px-3 flex items-center gap-3">
        <button onClick={() => dispatch(setDashboardMenuOpen(true))} aria-label="Open menu" className="p-2"><Icon name="menu" size={22} /></button>
        <span className="font-bold text-sm">Dashboard menu</span>
      </div>
      {open && (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-label="Dashboard menu">
          <div className="absolute inset-0 bg-ink/60" onClick={() => dispatch(setDashboardMenuOpen(false))} />
          <aside className="absolute left-0 top-0 bottom-0 w-[280px] max-w-[85vw] shadow-pop animate-fadeIn">
            <Suspense fallback={null}><DashboardSidebar user={user} onNavigate={() => dispatch(setDashboardMenuOpen(false))} /></Suspense>
          </aside>
        </div>
      )}

      <main className="flex-1 min-w-0 bg-white lg:bg-surface">
        <div className="bg-white min-h-[calc(100vh-72px)] lg:m-0">{children}</div>
      </main>
    </div>
  );
}
