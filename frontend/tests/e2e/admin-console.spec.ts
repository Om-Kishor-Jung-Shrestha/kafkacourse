import type { Page } from '@playwright/test';
import { test, expect } from './fixtures/test-fixtures';
import { open } from './helpers/hydration';
import { SEEDED } from './helpers/auth-helper';
import { apiLogin, createDraftCourse } from './helpers/api-helper';

test.describe('Admin / Super admin', () => {
  test('admin finds ANY course (even another creator’s draft) under All courses and previews it', async ({ adminPage: page, request }) => {
    const token = await apiLogin(request, SEEDED.creator);
    const { id, title } = await createDraftCourse(request, token);

    await open(page, '/admin?tab=courses');
    await page.getByRole('tab', { name: 'All courses' }).click();
    const row = page.getByRole('row', { name: new RegExp(title) });
    await expect(row).toBeVisible();
    await row.getByRole('link', { name: `Preview ${title}` }).click();
    await expect(page).toHaveURL(new RegExp(`/preview/${id}`));
    await expect(page.getByText('Preview mode')).toBeVisible();
    await expect(page.getByRole('link', { name: /Admin console/ })).toBeVisible();
  });

  // Each role gets its OWN signed-in page (API login + seeded session), so the two tests share nothing and cannot interfere
  // when they run in parallel. The login form itself is covered by auth.spec.ts.
  test('admin sidebar keeps the creator features (and hides super-admin settings)', async ({ adminPage: page }) => {
    await expectCreatorFeaturesInSidebar(page);
    await expect(page.getByRole('navigation', { name: 'Dashboard' }).locator('a[href="/superadmin"]')).toHaveCount(0);
  });

  test('super admin sidebar keeps the creator features and adds platform settings', async ({ superAdminPage: page }) => {
    await expectCreatorFeaturesInSidebar(page);
    await expect(page.getByRole('navigation', { name: 'Dashboard' }).locator('a[href="/superadmin"]')).toHaveText('Platform settings');
  });
});

async function expectCreatorFeaturesInSidebar(page: Page) {
  await expect(page).toHaveURL(/\/(admin|superadmin)/);
  const nav = page.getByRole('navigation', { name: 'Dashboard' });
  // The sidebar has TWO "Payouts" links on purpose (Teaching → creator payouts, Administration → platform payouts), so every
  // link is addressed by its destination, not by its text alone.
  const links: [string, string][] = [
    ['/creator/dashboard', 'Creator Studio'],
    ['/creator/dashboard?tab=sales', 'Sales'],
    ['/creator/dashboard?tab=payouts', 'Payouts'],
    ['/creator/courses/new', 'New course'],
    ['/admin?tab=courses', 'Courses & approvals'],
    ['/admin?tab=payouts', 'Payouts'],
  ];
  for (const [href, text] of links) await expect(nav.locator(`a[href="${href}"]`)).toHaveText(text);
  await expect(nav.getByRole('link', { name: 'Payouts' })).toHaveCount(2);
}
