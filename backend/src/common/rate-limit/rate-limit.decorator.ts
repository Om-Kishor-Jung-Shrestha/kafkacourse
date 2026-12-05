import { SetMetadata } from '@nestjs/common';

export interface RateLimitOptions {
  /** Max requests per window. */
  limit: number;
  windowMs: number;
  /** Counter name — requests are counted per (name, caller). Defaults to the route. */
  name?: string;
  /** `user` = authenticated user id (falls back to IP when anonymous); `ip` = client IP. Default `ip`. */
  by?: 'ip' | 'user';
}

export const RATE_LIMIT_KEY = 'rate-limit';
const MIN = 60_000;

/** Declares the limit for ONE route; pair it with `@UseGuards(..., RateLimitGuard)` (after JwtAuthGuard for `by: 'user'`). */
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);

/** The limits used across the API — one place to tune them. */
export const LIMITS = {
  login: { name: 'auth-login', limit: 20, windowMs: 15 * MIN, by: 'ip' },
  register: { name: 'auth-register', limit: 10, windowMs: 60 * MIN, by: 'ip' },
  otpSend: { name: 'auth-otp-send', limit: 5, windowMs: 10 * MIN, by: 'ip' },
  otpVerify: { name: 'auth-otp-verify', limit: 10, windowMs: 10 * MIN, by: 'ip' },
  refresh: { name: 'auth-refresh', limit: 120, windowMs: MIN, by: 'ip' },
  passwordWrite: { name: 'auth-password', limit: 5, windowMs: 15 * MIN, by: 'user' },
  reviewWrite: { name: 'review-write', limit: 20, windowMs: 60 * MIN, by: 'user' },
} satisfies Record<string, RateLimitOptions>;
