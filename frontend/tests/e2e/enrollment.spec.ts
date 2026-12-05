import { test, expect } from './fixtures/test-fixtures';
import { open } from './helpers/hydration';

test.describe('Enrollment (free course)', () => {
  test('a fresh learner enrolls in a free course and finds it under My Courses', async ({ freshLearnerPage: page }) => {
    await open(page, '/courses/guitar-basics');
    await page.getByRole('button', { name: 'Enroll for free' }).click();
    await expect(page).toHaveURL(/\/learn\//);
    await open(page, '/my-courses');
    await expect(page.getByText('Guitar Basics').first()).toBeVisible();
  });

  test('a signed-out visitor is sent to login when trying to enroll', async ({ page }) => {
    await open(page, '/courses/guitar-basics');
    await page.getByRole('button', { name: 'Enroll for free' }).click();
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});
