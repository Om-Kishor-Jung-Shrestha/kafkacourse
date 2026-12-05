import { ExecutionContext, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { MemoryRateLimitStore } from '../../../src/common/rate-limit/rate-limit.store';
import { RateLimitGuard } from '../../../src/common/rate-limit/rate-limit.guard';
import { RATE_LIMIT_KEY } from '../../../src/common/rate-limit/rate-limit.decorator';

describe('MemoryRateLimitStore (fixed window)', () => {
  it('allows up to the limit, then blocks, reporting remaining and a positive Retry-After', () => {
    let t = 1_000;
    const store = new MemoryRateLimitStore(() => t);
    const results = [1, 2, 3, 4].map(() => store.hit('k', 3, 60_000));
    expect(results.map((r) => r.allowed)).toEqual([true, true, true, false]);
    expect(results.map((r) => r.remaining)).toEqual([2, 1, 0, 0]);
    expect(results[3].retryAfterSec).toBe(60);
    t += 30_000;
    expect(store.hit('k', 3, 60_000).retryAfterSec).toBe(30);
  });

  it('the window resets after it elapses', () => {
    let t = 0;
    const store = new MemoryRateLimitStore(() => t);
    for (let i = 0; i < 3; i++) store.hit('k', 2, 1000);
    expect(store.hit('k', 2, 1000).allowed).toBe(false);
    t = 1000;
    expect(store.hit('k', 2, 1000).allowed).toBe(true);
  });

  it('counts keys independently', () => {
    const store = new MemoryRateLimitStore(() => 0);
    store.hit('a', 1, 1000);
    expect(store.hit('a', 1, 1000).allowed).toBe(false);
    expect(store.hit('b', 1, 1000).allowed).toBe(true);
  });

  it('memory stays bounded under a unique-key flood (oldest evicted)', () => {
    const store = new MemoryRateLimitStore(() => 0, 100);
    for (let i = 0; i < 1000; i++) store.hit(`k${i}`, 1, 60_000);
    expect(store.size).toBeLessThanOrEqual(100);
  });
});

describe('RateLimitGuard', () => {
  const OPTS = { name: 'x', limit: 2, windowMs: 60_000, by: 'user' as const };
  const ctx = (req: any, res: any = { setHeader: jest.fn() }, opts: any = OPTS) =>
    ({ getHandler: () => opts, switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }) } as unknown as ExecutionContext);
  const reflector = { get: jest.fn((key: string, handler: any) => (key === RATE_LIMIT_KEY ? handler : undefined)) } as unknown as Reflector;
  const guardWith = (store: MemoryRateLimitStore) => { const g = new RateLimitGuard(reflector); g.store = store; return g; };
  const env0 = { ...process.env };
  beforeEach(() => { process.env.RATE_LIMIT_ENABLED = 'true'; delete process.env.E2E_TEST_SUPPORT; delete process.env.E2E_TEST_SUPPORT_TOKEN; });
  afterAll(() => { process.env = env0; });

  it('throws 429 with Retry-After once the limit is exceeded', () => {
    const guard = guardWith(new MemoryRateLimitStore());
    const res = { setHeader: jest.fn() };
    const req = { ip: '1.1.1.1', user: { id: 'u1' }, headers: {} };
    expect(guard.canActivate(ctx(req, res))).toBe(true);
    expect(guard.canActivate(ctx(req, res))).toBe(true);
    let thrown: HttpException | undefined;
    try { guard.canActivate(ctx(req, res)); } catch (e) { thrown = e as HttpException; }
    expect(thrown).toBeInstanceOf(HttpException);
    expect(thrown!.getStatus()).toBe(429);
    expect(thrown!.getResponse()).toMatchObject({ statusCode: 429, retryAfterSeconds: expect.any(Number) });
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(String));
  });

  it('`by: user` counts per user, so two users behind one IP do not block each other', () => {
    const guard = guardWith(new MemoryRateLimitStore());
    const a = { ip: '9.9.9.9', user: { id: 'a' }, headers: {} };
    const b = { ip: '9.9.9.9', user: { id: 'b' }, headers: {} };
    guard.canActivate(ctx(a)); guard.canActivate(ctx(a));
    expect(() => guard.canActivate(ctx(a))).toThrow(HttpException);
    expect(guard.canActivate(ctx(b))).toBe(true);
  });

  it('`by: ip` counts per IP', () => {
    const guard = guardWith(new MemoryRateLimitStore());
    const o = { ...OPTS, by: 'ip' as const, limit: 1 };
    guard.canActivate(ctx({ ip: '1.1.1.1', headers: {} }, undefined, o));
    expect(() => guard.canActivate(ctx({ ip: '1.1.1.1', headers: {} }, undefined, o))).toThrow(HttpException);
    expect(guard.canActivate(ctx({ ip: '2.2.2.2', headers: {} }, undefined, o))).toBe(true);
  });

  it('routes without @RateLimit are untouched, and RATE_LIMIT_ENABLED=false disables it', () => {
    const guard = guardWith(new MemoryRateLimitStore());
    const req = { ip: '1.1.1.1', headers: {} };
    for (let i = 0; i < 20; i++) expect(guard.canActivate(ctx(req, undefined, null))).toBe(true);
    process.env.RATE_LIMIT_ENABLED = 'false';
    for (let i = 0; i < 20; i++) expect(guard.canActivate(ctx(req))).toBe(true);
  });

  describe('E2E test-token bypass', () => {
    const hammer = (headers: any) => {
      const guard = guardWith(new MemoryRateLimitStore());
      const o = { ...OPTS, by: 'ip' as const, limit: 1 };
      const req = { ip: '3.3.3.3', headers };
      guard.canActivate(ctx(req, undefined, o));
      return () => guard.canActivate(ctx(req, undefined, o));
    };
    it('is honoured only when test support is enabled, outside production, with the exact token', () => {
      Object.assign(process.env, { E2E_TEST_SUPPORT: 'true', E2E_TEST_SUPPORT_TOKEN: 'tok', NODE_ENV: 'test' });
      expect(hammer({ 'x-test-support-token': 'tok' })()).toBe(true);
      expect(hammer({ 'x-test-support-token': 'wrong' })).toThrow(HttpException);
      expect(hammer({})).toThrow(HttpException);
    });
    it('is NEVER honoured in production, nor when test support is off', () => {
      Object.assign(process.env, { E2E_TEST_SUPPORT: 'true', E2E_TEST_SUPPORT_TOKEN: 'tok', NODE_ENV: 'production' });
      expect(hammer({ 'x-test-support-token': 'tok' })).toThrow(HttpException);
      Object.assign(process.env, { E2E_TEST_SUPPORT: 'false', NODE_ENV: 'test' });
      expect(hammer({ 'x-test-support-token': 'tok' })).toThrow(HttpException);
    });
  });
});
