import { test, expect } from './fixtures/test-fixtures';
import { open } from './helpers/hydration';
import { API_URL, SEEDED, loginViaUi } from './helpers/auth-helper';

test.describe('Authentication', () => {
  test('login page renders the form', async ({ page }) => {
    await open(page, '/login');
    await expect(page.getByRole('heading', { name: 'Log in to your account' })).toBeVisible();
    await expect(page.getByLabel('Email')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Log in' })).toBeEnabled();
  });

  test('a learner logs in and lands on the dashboard', async ({ page }) => {
    await loginViaUi(page, SEEDED.learner);
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByRole('navigation', { name: 'Dashboard' })).toBeVisible();
  });

  test('an admin lands on the admin console', async ({ page }) => {
    await loginViaUi(page, SEEDED.admin);
    await expect(page).toHaveURL(/\/admin/);
  });

  test('wrong password shows an error and stays on /login', async ({ page }) => {
    await loginViaUi(page, SEEDED.learner, 'WrongPassword1');
    await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test('a protected page redirects a signed-out visitor to /login', async ({ page }) => {
    await open(page, '/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });

  test('log out returns to the public site', async ({ learnerPage: page }) => {
    await page.getByRole('button', { name: 'Account menu' }).click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
  });

  test('the API gateway is reachable (guards against the Kong start-up failure)', async ({ request }) => {
    const res = await request.get(`${API_URL}/api/auth/google/status`);
    expect(res.ok()).toBeTruthy();
  });
});
