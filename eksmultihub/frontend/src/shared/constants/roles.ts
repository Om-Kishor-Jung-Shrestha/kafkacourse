import type { UserRole } from '../types/user.types';

export const isCreatorRole = (r?: string | null): boolean => r === 'CREATOR' || r === 'ADMIN' || r === 'SUPERADMIN';
export const isAdminRole = (r?: string | null): boolean => r === 'ADMIN' || r === 'SUPERADMIN';
export const isSuperAdminRole = (r?: string | null): boolean => r === 'SUPERADMIN';

/** Where "Dashboard" lands, per role. */
export function dashboardHomeFor(role?: UserRole | string | null): string {
  if (role === 'SUPERADMIN') return '/superadmin';
  if (role === 'ADMIN') return '/admin';
  if (role === 'CREATOR') return '/creator/dashboard';
  return '/dashboard';
}
