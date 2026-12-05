import { test as base, expect, type Page } from '@playwright/test';
import { SEEDED, loginViaApi, loginViaUi, registerFreshLearner } from '../helpers/auth-helper';
import type { APIRequestContext } from '@playwright/test';
import { open, waitForHydration } from '../helpers/hydration';

type Fixtures = {
  /** A page already signed in as the seeded learner. */
  learnerPage: Page;
  /** A page signed in as a brand-new learner (isolated data). */
  freshLearnerPage: Page;
  adminPage: Page;
  /** A page signed in as the seeded super admin. */
  superAdminPage: Page;
  creatorPage: Page;
};

/**
 * Fast sign-in: API login + pre-seeded session, then open the landing page. If anything about that shortcut does not work, fall back to
 * typing into the real login form, so a fixture can never fail merely because of the optimisation.
 */
async function signIn(page: Page, request: APIRequestContext, email: string, path: string, landing: RegExp) {
  try {
    if (await loginViaApi(page, request, email)) {
      await open(page, path);
      await expect(page).toHaveURL(landing, { timeout: 10_000 });
      return;
    }
  } catch { /* fall through to the UI login */ }
  await loginViaUi(page, email);
  await expect(page).toHaveURL(landing);
  await waitForHydration(page);
}

/**
 * The API rate-limits login/register/OTP/password/review writes per IP and every spec shares one IP, so Node-side API calls (the `request`
 * fixture) carry the dev-stack test token, which the backend honours ONLY when E2E_TEST_SUPPORT=true outside production.
 * It is deliberately NOT sent by the browser: a custom header on a cross-origin browser request triggers a CORS preflight that the Kong
 * gateway's allow-list rejects. rate-limit.spec.ts imports from '@playwright/test' directly, so it sees the real limiter.
 */
export const E2E_API_HEADERS = { 'x-test-support-token': process.env.E2E_TEST_SUPPORT_TOKEN ?? 'e2e-local-dev-token' };

export const test = base.extend<Fixtures>({
  request: async ({ playwright }, use) => {
    const ctx = await playwright.request.newContext({ baseURL: process.env.E2E_BASE_URL ?? 'http://localhost', extraHTTPHeaders: E2E_API_HEADERS });
    await use(ctx);
    await ctx.dispose();
  },
  learnerPage: async ({ page, request }, use) => {
    await signIn(page, request, SEEDED.learner, '/dashboard', /\/dashboard/);
    await use(page);
  },
  freshLearnerPage: async ({ page, request }, use) => {
    const { email } = await registerFreshLearner(request);
    await signIn(page, request, email, '/dashboard', /\/dashboard/);
    await use(page);
  },
  adminPage: async ({ page, request }, use) => {
    await signIn(page, request, SEEDED.admin, '/admin', /\/admin/);
    await use(page);
  },
  superAdminPage: async ({ page, request }, use) => {
    await signIn(page, request, SEEDED.superadmin, '/admin', /\/(admin|superadmin)/);
    await use(page);
  },
  creatorPage: async ({ page, request }, use) => {
    await signIn(page, request, SEEDED.creator, '/dashboard', /\/dashboard/);
    await use(page);
  },
});

export { expect };
