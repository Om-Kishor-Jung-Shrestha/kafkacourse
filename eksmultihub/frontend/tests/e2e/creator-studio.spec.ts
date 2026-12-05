import { test, expect } from './fixtures/test-fixtures';
import { open } from './helpers/hydration';
import { SEEDED } from './helpers/auth-helper';
import { addSectionWithLesson, apiLogin, createDraftCourse } from './helpers/api-helper';

test.describe('Creator Studio dashboard', () => {
  test('tabs (General Courses / Sales / Payouts) switch without a page reload', async ({ creatorPage: page }) => {
    await open(page, '/creator/dashboard');
    await expect(page.getByRole('tab', { name: 'General Courses' })).toHaveAttribute('aria-selected', 'true');
    await page.evaluate(() => { (window as any).__noReload = true; });

    await page.getByRole('tab', { name: 'Sales' }).click();
    await expect(page).toHaveURL(/tab=sales/);
    await expect(page.getByRole('tab', { name: 'Sales' })).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('tab', { name: 'Payouts' }).click();
    await expect(page).toHaveURL(/tab=payouts/);
    await expect(page.getByRole('button', { name: 'Request payout' })).toBeVisible();

    expect(await page.evaluate(() => (window as any).__noReload)).toBe(true); // same document → client-side navigation
  });

  test('"My courses" table shows a new draft with status, approval and publication, and its actions', async ({ creatorPage: page, request }) => {
    const token = await apiLogin(request, SEEDED.creator);
    const { id, title } = await createDraftCourse(request, token);
    await open(page, '/creator/dashboard');
    await page.getByLabel('Search my courses').fill(title);
    const row = page.getByRole('row', { name: new RegExp(title) });
    await expect(row).toBeVisible();
    await expect(row.getByText('Draft')).toBeVisible();
    await expect(row.getByText('Not submitted')).toBeVisible();
    await expect(row.getByRole('link', { name: `Preview ${title}` })).toHaveAttribute('href', `/preview/${id}`);
    await expect(row.getByRole('link', { name: `Manage ${title}` })).toHaveAttribute('href', `/creator/courses/${id}/manage`);
  });

  test('Preview opens the real course player in preview mode (unpublished course, no enrollment)', async ({ creatorPage: page, request }) => {
    const token = await apiLogin(request, SEEDED.creator);
    const { id } = await createDraftCourse(request, token);
    await addSectionWithLesson(request, token, id);
    await open(page, `/preview/${id}`);
    await expect(page.getByText('Preview mode')).toBeVisible();
    await expect(page.getByText('E2E lesson').first()).toBeVisible();
    await expect(page.getByRole('checkbox')).toHaveCount(0); // preview never records progress
  });
});

test.describe('Lesson / video section is inline (no dialog)', () => {
  test('Add lesson expands in the page, with the video section visible immediately', async ({ creatorPage: page, request }) => {
    const token = await apiLogin(request, SEEDED.creator);
    const { id } = await createDraftCourse(request, token);
    await addSectionWithLesson(request, token, id);

    await open(page, `/creator/courses/${id}/manage`);
    await page.getByRole('tab', { name: /Video Content/ }).click();
    await page.getByRole('button', { name: /Add lesson/ }).click();

    await expect(page.getByTestId('lesson-editor')).toBeVisible();
    await expect(page.getByTestId('video-section')).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    const editor = page.getByTestId('lesson-editor'); // scope: the page also has a "New section title" field that a bare 'Title' label would match
    await editor.getByLabel('Title', { exact: true }).fill('Inline lesson');
    await page.getByRole('tab', { name: 'Video link' }).click();
    await editor.getByLabel('Video link', { exact: true }).fill('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await editor.getByLabel('Duration (minutes)').fill('2');
    await editor.getByRole('button', { name: 'Save lesson' }).click();

    await expect(page.getByTestId('lesson-editor')).toHaveCount(0); // closed itself
    await expect(page.getByText('Inline lesson')).toBeVisible();
  });
});

test.describe('Preview authorization is enforced by the backend', () => {
  test('401 without a token, 403 for a learner, 200 for the owner', async ({ request }) => {
    const creator = await apiLogin(request, SEEDED.creator);
    const { id } = await createDraftCourse(request, creator);
    const url = `${process.env.E2E_API_URL ?? 'http://localhost:8000'}/api/courses/${id}/player`;

    expect((await request.get(url)).status()).toBe(401);
    const learner = await apiLogin(request, SEEDED.learner);
    expect((await request.get(url, { headers: { Authorization: `Bearer ${learner}` } })).status()).toBe(403);
    expect((await request.get(url, { headers: { Authorization: `Bearer ${creator}` } })).status()).toBe(200);
    const admin = await apiLogin(request, SEEDED.admin);
    expect((await request.get(url, { headers: { Authorization: `Bearer ${admin}` } })).status()).toBe(200);
  });
});
