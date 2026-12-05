'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useLogout } from '@/features/auth';
import { useUnreadCount } from '@/features/notifications';
import { Avatar, Badge, Icon } from '@/shared/components/ui';
import { fullName, labelize } from '@/shared/lib/format';
import type { AuthUser } from '@/shared/types/user.types';
import { isMenuItemActive, menuFor } from '../utils/dashboard-menu';

export function DashboardSidebar({ user, onNavigate }: { user: AuthUser; onNavigate?: () => void }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const unread = useUnreadCount();
  const logout = useLogout();
  const tab = sp.get('tab');

  return (
    <nav aria-label="Dashboard" className="h-full flex flex-col bg-white">
      <div className="mx-4 mt-4 p-3 bg-surface flex items-center gap-3">
        <Avatar user={user} size={40} />
        <div className="min-w-0">
          <p className="font-bold text-sm truncate">{fullName(user)}</p>
          <Badge tone="teal">{labelize(user?.role ?? 'USER')}</Badge>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {menuFor(user, unread).map((g) => (
          <div key={g.title}>
            <p className="px-3 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-muted">{g.title}</p>
            <ul className="space-y-0.5">
              {g.items.map((i) => {
                const active = isMenuItemActive(i, pathname, tab);
                return (
                  <li key={i.href}>
                    <Link
                      href={i.href}
                      onClick={onNavigate}
                      aria-current={active ? 'page' : undefined}
                      className={`relative flex items-center gap-3 px-3 py-2.5 text-sm font-medium transition-colors ${active ? 'bg-primary-soft text-primary before:absolute before:left-0 before:top-1 before:bottom-1 before:w-[3px] before:bg-primary' : 'text-ink-soft hover:bg-surface hover:text-ink'}`}
                    >
                      <Icon name={i.icon} size={18} />
                      <span className="flex-1">{i.label}</span>
                      {!!i.badge && <span className="min-w-[20px] h-5 px-1.5 bg-error text-white text-[11px] font-bold rounded-full inline-flex items-center justify-center">{i.badge > 99 ? '99+' : i.badge}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-border p-3 space-y-0.5 shrink-0">
        <Link href="/courses" onClick={onNavigate} className="flex items-center gap-3 px-3 py-2.5 text-sm text-ink-soft hover:bg-surface"><Icon name="search" size={18} />Browse courses</Link>
        <button onClick={logout} className="w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-error hover:bg-red-50"><Icon name="logout" size={18} />Sign Out</button>
      </div>
    </nav>
  );
}
