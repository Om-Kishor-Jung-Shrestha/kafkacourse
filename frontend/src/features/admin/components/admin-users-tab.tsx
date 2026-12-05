'use client';
import { useMemo, useState } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useAuth } from '@/features/auth';
import { ErrorState, PageSpinner, useToast } from '@/shared/components/feedback';
import { Avatar, Icon, StatusBadge } from '@/shared/components/ui';
import { fullName, labelize, shortDate } from '@/shared/lib/format';
import { filterUsers } from '../utils/user-filters';
import { useBanUserMutation, useGetAdminUsersQuery, useReactivateUserMutation, useSuspendUserMutation } from '../api/admin-api';

/** Search / filter users and suspend, ban or reactivate them. */
export function AdminUsersTab() {
  const toast = useToast();
  const { user } = useAuth();
  const { data: users = [], isLoading, error, refetch } = useGetAdminUsersQuery();
  const [suspendUser] = useSuspendUserMutation();
  const [banUser] = useBanUserMutation();
  const [reactivateUser] = useReactivateUserMutation();
  const [userQ, setUserQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');

  async function act(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); }
  }
  const filteredUsers = useMemo(() => filterUsers(users, userQ, roleFilter), [users, userQ, roleFilter]);

  if (isLoading) return <PageSpinner />;
  if (error) return <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />;
  return (
    <>
          <>
            <div className="flex flex-wrap gap-3 mb-4">
              <div className="flex items-center border border-ink/70 h-11 px-3 flex-1 min-w-[220px] max-w-sm"><Icon name="search" size={16} className="text-ink-muted" /><input value={userQ} onChange={(e) => setUserQ(e.target.value)} placeholder="Search by name or email" aria-label="Search users" className="flex-1 outline-none px-2 text-sm bg-transparent" /></div>
              <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} aria-label="Filter by role" className="input w-auto"><option value="">All roles</option>{['USER', 'CREATOR', 'ADMIN', 'SUPERADMIN'].map((r) => <option key={r} value={r}>{labelize(r)}</option>)}</select>
            </div>
            <div className="border border-border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface text-left"><tr>{['User', 'Role', 'Status', 'Joined', ''].map((h) => <th key={h} className="px-4 py-3 font-bold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-border">
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar user={u} size={32} /><div className="min-w-0"><p className="font-bold truncate">{fullName(u)}</p><p className="text-xs text-ink-muted truncate">{u.email}</p></div></div></td>
                      <td className="px-4 py-3">{labelize(u.role)}</td>
                      <td className="px-4 py-3"><StatusBadge status={u.status} /></td>
                      <td className="px-4 py-3 whitespace-nowrap">{shortDate(u.createdAt)}</td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {u.role !== 'SUPERADMIN' && u.id !== user?.id && (u.status === 'ACTIVE' ? (
                          <>
                            <button onClick={() => confirm(`Suspend ${u.email}?`) && act(() => suspendUser({ id: u.id, reason: 'Policy violation' }).unwrap(), 'User suspended')} className="text-warning font-bold hover:underline mr-3">Suspend</button>
                            <button onClick={() => confirm(`Ban ${u.email}?`) && act(() => banUser({ id: u.id, reason: 'Policy violation' }).unwrap(), 'User banned')} className="text-error font-bold hover:underline">Ban</button>
                          </>
                        ) : <button onClick={() => act(() => reactivateUser(u.id).unwrap(), 'User reactivated')} className="text-primary font-bold hover:underline">Reactivate</button>)}
                      </td>
                    </tr>
                  ))}
                  {filteredUsers.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-ink-muted">No users match.</td></tr>}
                </tbody>
              </table>
            </div>
          </>
    </>
  );
}
