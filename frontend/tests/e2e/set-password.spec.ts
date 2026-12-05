import { test, expect } from './fixtures/test-fixtures';
import { open } from './helpers/hydration';
import { API_URL, PASSWORD, loginViaUi } from './helpers/auth-helper';
import { authHeaders, createGoogleOnlyUser, registerLearnerSession, seedBrowserSession } from './helpers/api-helper';

const NEW_PASSWORD = 'BrandNewPassw0rd!';

test.describe('Google-only account: Set password', () => {
  test('shows "Set password" (no current-password field), then the account can log in with email + password AND still has Google', async ({ page, request, browser }) => {
    const user = await createGoogleOnlyUser(request);
    await seedBrowserSession(page, user);
    await open(page, '/profile');
    await page.getByRole('tab', { name: /password|security/i }).click();

    const form = page.getByTestId('set-password-form');
    await expect(form).toBeVisible();
    await expect(page.getByLabel('Current password', { exact: true })).toHaveCount(0);
    await expect(page.getByTestId('change-password-form')).toHaveCount(0);

    await form.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
    await form.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD);
    await form.getByRole('button', { name: 'Set password' }).click();
    await expect(page.getByText(/Password set/)).toBeVisible();

    // the tab flips to "Change password" because the account now has one
    await expect(page.getByTestId('change-password-form')).toBeVisible();
    await expect(page.getByTestId('set-password-form')).toHaveCount(0);

    // a brand-new browser context logs in with the NEW password through the real form
    const ctx = await browser.newContext();
    const other = await ctx.newPage();
    await loginViaUi(other, user.email, NEW_PASSWORD);
    await expect(other).toHaveURL(/\/dashboard/);
    await ctx.close();

    // …and Google stays connected (the API reports both methods)
    const me = await (await request.get(`${API_URL}/api/auth/me`, { headers: authHeaders((await (await request.post(`${API_URL}/api/auth/login`, { data: { email: user.email, password: NEW_PASSWORD } })).json()).accessToken) })).json();
    expect(me).toMatchObject({ hasPassword: true, googleLinked: true });
  });

  test('a mismatched confirmation is rejected in the UI and nothing is saved', async ({ page, request }) => {
    const user = await createGoogleOnlyUser(request);
    await seedBrowserSession(page, user);
    await open(page, '/profile');
    await page.getByRole('tab', { name: /password|security/i }).click();
    const form = page.getByTestId('set-password-form');
    await form.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
    await form.getByLabel('Confirm new password', { exact: true }).fill('Different1Password');
    await form.getByRole('button', { name: 'Set password' }).click();
    await expect(form.getByRole('alert')).toHaveText('Passwords do not match.');
    const login = await request.post(`${API_URL}/api/auth/login`, { data: { email: user.email, password: NEW_PASSWORD } });
    expect(login.ok()).toBeFalsy();
  });

  test('the API enforces it too: weak password → 400, mismatch → 400, signed-out → 401', async ({ request }) => {
    const user = await createGoogleOnlyUser(request);
    const post = (data: object, token: string | null = user.accessToken) => request.post(`${API_URL}/api/auth/password/set`, { headers: token ? authHeaders(token) : {}, data });
    expect((await post({ newPassword: 'weak', confirmPassword: 'weak' })).status()).toBe(400);
    expect((await post({ newPassword: NEW_PASSWORD, confirmPassword: 'Nope1Nope1' })).status()).toBe(400);
    expect((await post({ newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }, null)).status()).toBe(401);
  });

  test('setting a password twice is refused (409): the first password cannot be overwritten', async ({ request }) => {
    const user = await createGoogleOnlyUser(request);
    const body = { newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD };
    const first = await request.post(`${API_URL}/api/auth/password/set`, { headers: authHeaders(user.accessToken), data: body });
    expect(first.status()).toBe(201);
    const fresh = (await first.json()).accessToken as string;
    const second = await request.post(`${API_URL}/api/auth/password/set`, { headers: authHeaders(fresh), data: { newPassword: 'AnotherPassw0rd!', confirmPassword: 'AnotherPassw0rd!' } });
    expect(second.status()).toBe(409);
    expect((await request.post(`${API_URL}/api/auth/login`, { data: { email: user.email, password: NEW_PASSWORD } })).ok()).toBeTruthy();
  });
});

test.describe('Email account: Change password', () => {
  test('shows the Change form (with current password) and the set endpoint is refused for it', async ({ page, request }) => {
    const learner = await registerLearnerSession(request);
    await seedBrowserSession(page, learner);
    await open(page, '/profile');
    await page.getByRole('tab', { name: /password|security/i }).click();
    await expect(page.getByTestId('change-password-form')).toBeVisible();
    await expect(page.getByLabel('Current password', { exact: true })).toBeVisible();
    await expect(page.getByTestId('set-password-form')).toHaveCount(0);

    const res = await request.post(`${API_URL}/api/auth/password/set`, { headers: authHeaders(learner.accessToken), data: { newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD } });
    expect(res.status()).toBe(409);
  });

  test('a wrong current password is rejected; the right one changes it', async ({ page, request }) => {
    const learner = await registerLearnerSession(request);
    await seedBrowserSession(page, learner);
    await open(page, '/profile');
    await page.getByRole('tab', { name: /password|security/i }).click();
    const form = page.getByTestId('change-password-form');

    await form.getByLabel('Current password', { exact: true }).fill('WrongCurrent1');
    await form.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD);
    await form.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD);
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(form.getByRole('alert')).toHaveText('Current password is incorrect');

    await form.getByLabel('Current password', { exact: true }).fill(PASSWORD);
    await form.getByRole('button', { name: 'Change password' }).click();
    await expect(page.getByText(/Password changed/)).toBeVisible();
    expect((await request.post(`${API_URL}/api/auth/login`, { data: { email: learner.email, password: NEW_PASSWORD } })).ok()).toBeTruthy();
    expect((await request.post(`${API_URL}/api/auth/login`, { data: { email: learner.email, password: PASSWORD } })).ok()).toBeFalsy();
  });
});
