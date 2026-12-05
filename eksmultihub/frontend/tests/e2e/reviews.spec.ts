import { test, expect } from './fixtures/test-fixtures';
import { open } from './helpers/hydration';
import { API_URL, SEEDED } from './helpers/auth-helper';
import { apiLogin, authHeaders, createPublishedFreeCourse, enrollViaApi, postReview, registerLearnerSession, seedBrowserSession } from './helpers/api-helper';

/** Every test builds its OWN published course, so counts / averages never depend on seeded or shared data. */
async function freshCourse(request: import('@playwright/test').APIRequestContext) {
  const creator = await apiLogin(request, SEEDED.creator);
  const admin = await apiLogin(request, SEEDED.admin);
  return createPublishedFreeCourse(request, creator, admin);
}

test.describe('Course reviews — eligibility', () => {
  test('a signed-out visitor sees the reviews area with a login prompt and no form', async ({ page, request }) => {
    const course = await freshCourse(request);
    await open(page, `/courses/${course.slug}`);
    await expect(page.getByTestId('no-reviews')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in' }).last()).toBeVisible();
    await expect(page.getByTestId('review-form')).toHaveCount(0);
  });

  test('a signed-in learner who has NOT enrolled cannot review: explained in the UI and refused by the API', async ({ page, request }) => {
    const course = await freshCourse(request);
    const learner = await registerLearnerSession(request);
    await seedBrowserSession(page, learner);
    await open(page, `/courses/${course.slug}`);

    await expect(page.getByTestId('review-blocked')).toHaveText('Enroll in this course to leave a review.');
    await expect(page.getByTestId('review-form')).toHaveCount(0);

    const direct = await postReview(request, learner.accessToken, course.id, 5, 'Sneaky');
    expect(direct.status()).toBe(403);
  });

  test('the API rejects an unauthenticated review with 401', async ({ request }) => {
    const course = await freshCourse(request);
    expect((await postReview(request, null, course.id, 5)).status()).toBe(401);
  });

  test('the API rejects out-of-range ratings, an oversized comment and spoofed fields with 400', async ({ request }) => {
    const course = await freshCourse(request);
    const learner = await registerLearnerSession(request);
    expect((await enrollViaApi(request, learner.accessToken, course.id)).ok()).toBeTruthy();
    for (const body of [{ courseId: course.id, rating: 0 }, { courseId: course.id, rating: 6 }, { courseId: course.id, rating: 3.5 }, { courseId: course.id, rating: 4, comment: 'x'.repeat(1001) }, { courseId: course.id, rating: 4, userId: 'someone-else' }]) {
      const res = await request.post(`${API_URL}/api/reviews`, { headers: authHeaders(learner.accessToken), data: body });
      expect(res.status(), JSON.stringify(body).slice(0, 80)).toBe(400);
    }
  });
});

test.describe('Course reviews — the learner journey', () => {
  test('an enrolled learner writes, edits and deletes a review; the summary follows every step', async ({ page, request }) => {
    const course = await freshCourse(request);
    const learner = await registerLearnerSession(request);
    expect((await enrollViaApi(request, learner.accessToken, course.id)).ok()).toBeTruthy();
    await seedBrowserSession(page, learner);
    await open(page, `/courses/${course.slug}`);

    // create
    const form = page.getByTestId('review-form');
    await expect(form).toBeVisible();
    await form.getByRole('radio', { name: '4 stars' }).click();
    await form.getByLabel('Your review').fill('Clear and practical.');
    await form.getByRole('button', { name: 'Submit review' }).click();

    await expect(page.getByText('Thanks for your review!')).toBeVisible();
    await expect(page.getByTestId('review-form')).toHaveCount(0); // one review per learner: the form is replaced
    await expect(page.getByTestId('my-review')).toContainText('Clear and practical.');
    await expect(page.getByTestId('rating-average')).toHaveText('4.0');
    await expect(page.getByTestId('rating-count')).toHaveText('1');
    await expect(page.getByTestId('review-item')).toHaveCount(1);

    // edit
    await page.getByRole('button', { name: 'Edit review' }).click();
    await page.getByTestId('review-edit-form').getByRole('radio', { name: '2 stars' }).click();
    await page.getByTestId('review-edit-form').getByLabel('Your review').fill('Changed my mind.');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Review updated')).toBeVisible();
    await expect(page.getByTestId('rating-average')).toHaveText('2.0');
    await expect(page.getByTestId('review-list')).toContainText('Changed my mind.');

    // the change survives a reload (it is server state, not client state)
    await page.reload();
    await expect(page.getByTestId('rating-average')).toHaveText('2.0');

    // delete (needs confirmation)
    await page.getByRole('button', { name: 'Delete review' }).click();
    await page.getByRole('button', { name: 'Confirm delete' }).click();
    await expect(page.getByText('Review deleted')).toBeVisible();
    await expect(page.getByTestId('no-reviews')).toBeVisible();
    await expect(page.getByTestId('review-form')).toBeVisible(); // may review again
  });

  test('a second review of the same course is refused with 409 and does not change the average', async ({ request }) => {
    const course = await freshCourse(request);
    const learner = await registerLearnerSession(request);
    await enrollViaApi(request, learner.accessToken, course.id);
    expect((await postReview(request, learner.accessToken, course.id, 5)).status()).toBe(201);
    expect((await postReview(request, learner.accessToken, course.id, 1)).status()).toBe(409);
    const page1 = await (await request.get(`${API_URL}/api/courses/${course.id}/reviews`)).json();
    expect(page1.summary).toMatchObject({ count: 1, average: 5 });
  });

  test('two simultaneous submissions create exactly ONE review', async ({ request }) => {
    const course = await freshCourse(request);
    const learner = await registerLearnerSession(request);
    await enrollViaApi(request, learner.accessToken, course.id);
    const results = await Promise.all([postReview(request, learner.accessToken, course.id, 5, 'a'), postReview(request, learner.accessToken, course.id, 2, 'b')]);
    expect(results.map((r) => r.status()).sort()).toEqual([201, 409]);
    expect((await (await request.get(`${API_URL}/api/courses/${course.id}/reviews`)).json()).total).toBe(1);
  });

  test("another learner cannot edit or delete someone else's review", async ({ request }) => {
    const course = await freshCourse(request);
    const [author, intruder] = [await registerLearnerSession(request), await registerLearnerSession(request)];
    await enrollViaApi(request, author.accessToken, course.id);
    await enrollViaApi(request, intruder.accessToken, course.id);
    const created = await (await postReview(request, author.accessToken, course.id, 5, 'Mine')).json();

    const patch = await request.patch(`${API_URL}/api/reviews/${created.id}`, { headers: authHeaders(intruder.accessToken), data: { rating: 1 } });
    const del = await request.delete(`${API_URL}/api/reviews/${created.id}`, { headers: authHeaders(intruder.accessToken) });
    expect([patch.status(), del.status()]).toEqual([403, 403]);
    const after = await (await request.get(`${API_URL}/api/courses/${course.id}/reviews`)).json();
    expect(after.items[0]).toMatchObject({ rating: 5, comment: 'Mine' });
  });

  test('the public review feed never exposes reviewer ids or e-mail addresses', async ({ request }) => {
    const course = await freshCourse(request);
    const learner = await registerLearnerSession(request);
    await enrollViaApi(request, learner.accessToken, course.id);
    await postReview(request, learner.accessToken, course.id, 5, 'Nice');
    const text = await (await request.get(`${API_URL}/api/courses/${course.id}/reviews`)).text();
    expect(text).not.toContain(learner.email);
    expect(text).not.toContain('"userId"');
    expect(text).not.toContain('"email"');
  });
});

test.describe('Course reviews — many reviews', () => {
  test('summary, distribution, sorting and pagination are correct across several learners', async ({ page, request }) => {
    const course = await freshCourse(request);
    const ratings = [5, 5, 4, 3, 1, 5, 2]; // 7 reviews → 2 pages of 5; average 25/7 ≈ 3.6
    for (const [i, rating] of ratings.entries()) {
      const l = await registerLearnerSession(request);
      expect((await enrollViaApi(request, l.accessToken, course.id)).ok()).toBeTruthy();
      expect((await postReview(request, l.accessToken, course.id, rating, `Review number ${i + 1}`)).status()).toBe(201);
    }

    const feed = await (await request.get(`${API_URL}/api/courses/${course.id}/reviews?pageSize=50&sort=highest`)).json();
    expect(feed.summary).toEqual({ average: 3.6, count: 7, distribution: { '1': 1, '2': 1, '3': 1, '4': 1, '5': 3 } });
    expect(feed.items.map((r: any) => r.rating)).toEqual([5, 5, 5, 4, 3, 2, 1]);

    await open(page, `/courses/${course.slug}`);
    await expect(page.getByTestId('rating-average')).toHaveText('3.6');
    await expect(page.getByTestId('rating-count')).toHaveText('7');
    await expect(page.getByTestId('review-item')).toHaveCount(5);
    await expect(page.getByTestId('review-page')).toHaveText('Page 1 of 2');

    await page.getByRole('button', { name: 'Next', exact: true }).click();
    await expect(page.getByTestId('review-page')).toHaveText('Page 2 of 2');
    await expect(page.getByTestId('review-item')).toHaveCount(2);

    await page.getByLabel('Sort by').selectOption('highest');
    await expect(page.getByTestId('review-page')).toHaveText('Page 1 of 2');
    await expect(page.getByTestId('review-item').first()).toContainText(/Review number (1|2|6)/);
  });
});
