import type { UserRole } from '@/shared/types/user.types';

export type UserStatus = 'ACTIVE' | 'SUSPENDED' | 'BANNED' | string;

export interface AdminUser {
  id: string;
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  role: UserRole;
  status?: UserStatus;
  createdAt?: string;
  [key: string]: any;
}

export type PayoutDecision = 'PROCESSED' | 'FAILED';

export interface StorageProviderInfo { id: string; label: string; configured: boolean; [k: string]: any }
export interface StorageStatus { active: string; envDefault: string; providers: StorageProviderInfo[]; usage: Record<string, unknown>[]; [k: string]: any }
