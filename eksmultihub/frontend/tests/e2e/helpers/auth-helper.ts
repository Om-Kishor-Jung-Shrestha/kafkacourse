import { APIRequestContext, Page, expect } from '@playwright/test';
import { open } from './hydration';

export const API_URL = process.env.E2E_API_URL ?? 'http://localhost:8000';
export const PASSWORD = process.env.E2E_PASSWORD ?? 'Password123!';

/** Accounts created by backend/prisma/seed.ts (all share PASSWORD). */
export const SEEDED = {
  learner: 'user1@multihub.dev',
  creator: 'omkishor.28471@student.trinity.edu.np',
  admin: 'luciferdrose124@gmail.com',
  superadmin: 'omshrestha40@gmail.com',
} as const;

/** Creates a brand-new learner through the API → test data that no other test shares. */
export async function registerFreshLearner(request: APIRequestContext): Promise<{ email: string }> {
  const email = `e2e+${Date.now()}-${Math.random().toString(36).slice(2, 8)}@multihub.dev`;
  const res = await request.post(`${API_URL}/api/auth/register`, { data: { email, password: PASSWORD, firstName: 'E2E', lastName: 'Learner' } });
  expect(res.ok(), `register failed: ${res.status()} ${await res.text()}`).toBeTruthy();
  return { email };
}

/** Logs in through the real login form. (`exact`: the form also has a "Show password" toggle whose label contains "password".) */
export async function loginViaUi(page: Page, email: string, password = PASSWORD) {
  await open(page, '/login'); // the submit button stays disabled until hydration, so typing/clicking can never race it
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Log in' }).click();
}

/**
 * Signs in WITHOUT the UI: logs in through the API and pre-seeds the browser session (the same three localStorage keys the app's
 * token-storage writes). ~2 s faster per test than typing into the form; the login form itself is still covered by auth.spec.ts.
 * Seeding happens once per browser tab (sessionStorage flag), so a later "Log out" is not undone by the next page load.
 * Returns false when the API answer does not look like a session, so callers can fall back to loginViaUi.
 */
export async function loginViaApi(page: Page, request: APIRequestContext, email: string, password = PASSWORD): Promise<boolean> {
  const res = await request.post(`${API_URL}/api/auth/login`, { data: { email, password } });
  if (!res.ok()) return false;
  const body = await res.json();
  if (!body?.accessToken || !body?.refreshToken || !body?.user) return false;
  await page.addInitScript(
    ([access, refresh, user]) => {
      try {
        if (sessionStorage.getItem('__e2e_session_seeded')) return;
        localStorage.setItem('accessToken', access);
        localStorage.setItem('refreshToken', refresh);
        localStorage.setItem('user', user);
        sessionStorage.setItem('__e2e_session_seeded', '1');
      } catch { /* storage unavailable: loginViaUi fallback handles it */ }
    },
    [body.accessToken as string, body.refreshToken as string, JSON.stringify(body.user)],
  );
  return true;
}
