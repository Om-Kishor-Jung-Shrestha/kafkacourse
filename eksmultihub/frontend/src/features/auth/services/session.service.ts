import type { AuthUser } from '@/shared/types/user.types';
import { clearSession, getAccessToken, getRefreshToken, getStoredUser, onAuthChange, saveSession, updateStoredUser } from '@/infrastructure/api';
import { refreshSession } from '@/infrastructure/api/refresh-session';

/** Session persistence for the auth feature (thin, typed wrapper over the transport-level token storage). */
export const getCurrentUser = (): AuthUser | null => getStoredUser<AuthUser>();
export { clearSession, getAccessToken, getRefreshToken, onAuthChange, refreshSession, saveSession, updateStoredUser };
