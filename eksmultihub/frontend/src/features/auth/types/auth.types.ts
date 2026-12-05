import type { AuthUser } from '@/shared/types/user.types';

export interface LoginRequest { email: string; password: string }
export interface RegisterRequest { email: string; password: string; firstName: string; lastName?: string }
export interface AuthTokens { accessToken: string; refreshToken: string; user: AuthUser }
export type OtpPurpose = 'REGISTRATION' | 'LOGIN' | 'PASSWORD_RESET';
