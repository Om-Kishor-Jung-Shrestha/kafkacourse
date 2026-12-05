import { test, expect } from '@playwright/test';
import { API_URL } from './helpers/auth-helper';

// No test token → this spec sees the REAL limiter, exactly like an anonymous attacker would.
test.use({ extraHTTPHeaders: {} });

test.describe('API rate limiting', () => {
  test('repeated OTP requests from one client are cut off with 429 + Retry-After, while the API stays up for everyone else', async ({ request }) => {
    // An invalid purpose is rejected by validation (400) AFTER the limiter counted the attempt, so no e-mail is ever sent.
    const attempt = () => request.post(`${API_URL}/api/auth/otp/send`, { data: { email: 'rate-limit@multihub.dev', purpose: 'NOT_A_PURPOSE' } });
    let blocked;
    for (let i = 0; i < 12 && !blocked; i++) {
      const res = await attempt();
      if (res.status() === 429) blocked = res;
      else expect(res.status()).toBe(400);
    }
    expect(blocked, 'expected a 429 within 12 attempts (limit is 5 per 10 minutes)').toBeDefined();
    expect(Number(blocked!.headers()['retry-after'])).toBeGreaterThan(0);
    expect(await blocked!.json()).toMatchObject({ statusCode: 429, message: expect.stringMatching(/too many requests/i) });

    // Unrelated routes are not collateral damage.
    expect((await request.get(`${API_URL}/api/courses`)).ok()).toBeTruthy();
  });
  // Login throttling is covered by backend/test/api/rate-limit.api-spec.ts: flooding /login here would exhaust the IP's bucket
  // for every other spec's real login form.
});
