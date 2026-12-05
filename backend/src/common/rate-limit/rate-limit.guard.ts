import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import * as crypto from 'crypto';
import { RATE_LIMIT_KEY, RateLimitOptions } from './rate-limit.decorator';
import { defaultRateLimitStore, MemoryRateLimitStore } from './rate-limit.store';

/** Read per request (not at import) so operators and tests can flip it without re-importing modules. */
export const rateLimitEnabled = () => (process.env.RATE_LIMIT_ENABLED ?? 'true') !== 'false';

/**
 * E2E-only escape hatch: when the test-support routes are enabled (never in production) a request carrying the shared test token is not
 * counted, so the browser suite can log in dozens of times from one IP. The dedicated rate-limit E2E spec omits the header on purpose.
 */
function isTestBypass(req: any): boolean {
  const expected = process.env.E2E_TEST_SUPPORT_TOKEN;
  if ((process.env.NODE_ENV ?? 'development') === 'production' || process.env.E2E_TEST_SUPPORT !== 'true' || !expected) return false;
  const given = String(req.headers?.['x-test-support-token'] ?? '');
  const a = Buffer.from(given), b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

@Injectable()
export class RateLimitGuard implements CanActivate {
  /** Replaceable in tests. A plain field (not a constructor parameter) so Nest's DI only has to resolve the Reflector. */
  store: MemoryRateLimitStore = defaultRateLimitStore;

  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const opts = this.reflector.get<RateLimitOptions | undefined>(RATE_LIMIT_KEY, context.getHandler());
    if (!opts || !rateLimitEnabled()) return true;
    const http = context.switchToHttp();
    const req = http.getRequest<any>();
    if (isTestBypass(req)) return true;

    const caller = opts.by === 'user' && req.user?.id ? `user:${req.user.id}` : `ip:${req.ip ?? req.socket?.remoteAddress ?? 'unknown'}`;
    const name = opts.name ?? `${req.method}:${req.route?.path ?? req.url}`;
    const d = this.store.hit(`${name}|${caller}`, opts.limit, opts.windowMs);

    const res = http.getResponse<any>();
    res.setHeader?.('X-RateLimit-Limit', String(d.limit));
    res.setHeader?.('X-RateLimit-Remaining', String(d.remaining));
    if (!d.allowed) {
      res.setHeader?.('Retry-After', String(d.retryAfterSec));
      throw new HttpException({ statusCode: 429, error: 'Too Many Requests', message: `Too many requests. Try again in ${d.retryAfterSec} seconds.`, retryAfterSeconds: d.retryAfterSec }, HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }
}
