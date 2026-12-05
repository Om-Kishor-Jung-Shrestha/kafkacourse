import { test, expect } from './fixtures/test-fixtures';
import { open } from './helpers/hydration';

test.describe('Courses', () => {
  test('browse the catalog', async ({ page }) => {
    // Every E2E run publishes fresh courses (reviews, enrollment specs), so a seeded course drifts off page 1 of the unfiltered catalog.
    // Filtering by a term keeps this test independent of how much data earlier runs left behind.
    await open(page, '/courses?q=React');
    await expect(page.getByRole('link', { name: /React for Beginners/ }).first()).toBeVisible();
  });

  test('open a course and see its details and call to action', async ({ page }) => {
    await open(page, '/courses/react-for-beginners');
    await expect(page.getByRole('heading', { level: 1, name: 'React for Beginners' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Add to cart|Enroll for free/ })).toBeVisible();
  });

  test('search finds a course by title', async ({ page }) => {
    await open(page, '/');
    await page.getByRole('search').getByLabel('Search courses').fill('Kubernetes');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/q=Kubernetes/);
    await expect(page.getByText('Kubernetes for Developers').first()).toBeVisible();
  });

  test('new course: a thumbnail can be chosen before the draft exists and is attached on "Create draft"', async ({ creatorPage: page }) => {
    await open(page, '/creator/courses/new');
    await expect(page.getByText(/Save your draft first/i)).toHaveCount(0);

    await page.getByLabel('Course title *').fill(`E2E course ${Date.now()}`);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64'); // 1×1 PNG
    await page.locator('input[type="file"]').first().setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: png });
    await page.getByRole('button', { name: 'Create draft' }).click();

    await expect(page).toHaveURL(/\/creator\/courses\/[^/]+\/manage/);
    await expect(page.locator('img[src*="/api/files/"]').first()).toBeVisible({ timeout: 20_000 });
  });
});
