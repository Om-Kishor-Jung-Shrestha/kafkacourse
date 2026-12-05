'use client';
import Link from 'next/link';
import { useLogout } from '@/features/auth';
import { Avatar } from '@/shared/components/ui';
import { dashboardHomeFor } from '@/shared/constants/roles';
import { fullName } from '@/shared/lib/format';
import type { AuthUser } from '@/shared/types/user.types';

/** Avatar button + dropdown (name, email, Dashboard, Log out). */
export function AccountMenu({ user, open, onToggle, onClose }: { user: AuthUser; open: boolean; onToggle: () => void; onClose: () => void }) {
  const logout = useLogout();
  return (
    <div className="relative">
      <button onClick={onToggle} className="p-1 rounded-full hover:ring-2 hover:ring-border" aria-label="Account menu" aria-expanded={open}>
        <Avatar user={user} size={40} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-72 bg-white border border-border shadow-pop animate-fadeIn z-50">
          <div className="flex items-center gap-3 p-4 border-b border-border">
            <Avatar user={user} size={52} />
            <div className="min-w-0">
              <p className="font-bold truncate">{fullName(user)}</p>
              <p className="text-xs text-ink-muted truncate">{user.email}</p>
            </div>
          </div>
          <Link href={dashboardHomeFor(user.role)} onClick={onClose} className="block px-4 py-2.5 text-sm hover:bg-surface hover:text-primary">Dashboard</Link>
          <div className="border-t border-border" />
          <button onClick={() => { onClose(); logout(); }} className="w-full text-left px-4 py-2.5 text-sm hover:bg-surface hover:text-primary">Log out</button>
        </div>
      )}
    </div>
  );
}
