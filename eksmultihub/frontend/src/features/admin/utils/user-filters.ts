import { fullName } from '@/shared/lib/format';
import type { AdminUser } from '../types/admin.types';

/** Admin → Users: role filter + free-text search over name and email (case-insensitive). */
export function filterUsers(users: AdminUser[], query: string, role: string): AdminUser[] {
  const needle = query.trim().toLowerCase();
  return users.filter((u) => (!role || u.role === role) && (!needle || `${u.email} ${fullName(u)}`.toLowerCase().includes(needle)));
}

/** Per-role head-count, for the filter chips. */
export function countByRole(users: AdminUser[]): Record<string, number> {
  return users.reduce<Record<string, number>>((acc, u) => ({ ...acc, [u.role]: (acc[u.role] ?? 0) + 1 }), {});
}
