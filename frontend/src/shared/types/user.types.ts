export type UserRole = 'USER' | 'CREATOR' | 'ADMIN' | 'SUPERADMIN';

/** The signed-in user as returned by the API (subset the UI relies on). */
export interface AuthUser {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  avatarUrl?: string | null;
  role: UserRole;
  isEmailVerified?: boolean;
  [key: string]: unknown;
}
