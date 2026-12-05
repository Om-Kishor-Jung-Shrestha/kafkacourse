import { test, expect } from './fixtures/test-fixtures';

test.describe('Dashboard shell keeps the global header', () => {
  test('learner dashboard: header (search, account menu) AND sidebar are visible', async ({ learnerPage: page }) => {
    const header = page.getByRole('banner');
    await expect(header.getByRole('search')).toBeVisible();
    await expect(header.getByRole('button', { name: 'Account menu' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Dashboard' })).toBeVisible();
  });

  test('admin console also shows the header', async ({ adminPage: page }) => {
    await expect(page.getByRole('banner').getByRole('search')).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Dashboard' })).toBeVisible();
  });
});
