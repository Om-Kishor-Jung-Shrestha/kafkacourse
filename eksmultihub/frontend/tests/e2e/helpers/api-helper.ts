import { APIRequestContext, expect } from '@playwright/test';
import { API_URL, PASSWORD } from './auth-helper';

const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function apiLogin(request: APIRequestContext, email: string, password = PASSWORD): Promise<string> {
  const res = await request.post(`${API_URL}/api/auth/login`, { data: { email, password } });
  expect(res.ok(), `login failed for ${email}: ${res.status()}`).toBeTruthy();
  return (await res.json()).accessToken as string;
}

/** Creates a brand-new DRAFT course owned by the token's user — isolated test data. Returns { id, title }. */
export async function createDraftCourse(request: APIRequestContext, token: string, titlePrefix = 'E2E course') {
  const title = `${titlePrefix} ${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const res = await request.post(`${API_URL}/api/courses`, { headers: bearer(token), data: { title } });
  expect(res.ok(), `create course failed: ${res.status()} ${await res.text()}`).toBeTruthy();
  const course = await res.json();
  return { id: course.id as string, title, slug: course.slug as string };
}

/** Adds a section containing one lesson (with a pasted video link) so the preview has something to play. */
export async function addSectionWithLesson(request: APIRequestContext, token: string, courseId: string) {
  const s = await request.post(`${API_URL}/api/courses/${courseId}/sections`, { headers: bearer(token), data: { title: 'E2E section' } });
  expect(s.ok(), await s.text()).toBeTruthy();
  const section = await s.json();
  const l = await request.post(`${API_URL}/api/courses/${courseId}/sections/${section.id}/lessons`, {
    headers: bearer(token), data: { title: 'E2E lesson', content: 'Notes', durationSeconds: 60, videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  });
  expect(l.ok(), await l.text()).toBeTruthy();
  return { sectionId: section.id as string, lessonId: (await l.json()).id as string };
}

export const authHeaders = bearer;

const TEST_SUPPORT_TOKEN = process.env.E2E_TEST_SUPPORT_TOKEN ?? 'e2e-local-dev-token';
const ONE_PX_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

export interface Session { accessToken: string; refreshToken: string; user: Record<string, any> }

/** Fresh learner via the public API; returns a usable session (isolated data). */
export async function registerLearnerSession(request: APIRequestContext): Promise<Session & { email: string }> {
  const email = `e2e+${Date.now()}-${Math.random().toString(36).slice(2, 8)}@multihub.dev`;
  const reg = await request.post(`${API_URL}/api/auth/register`, { data: { email, password: PASSWORD, firstName: 'E2E', lastName: 'Learner' } });
  expect(reg.ok(), `register failed: ${reg.status()} ${await reg.text()}`).toBeTruthy();
  const login = await request.post(`${API_URL}/api/auth/login`, { data: { email, password: PASSWORD } });
  expect(login.ok(), `login failed: ${login.status()}`).toBeTruthy();
  return { email, ...(await login.json()) };
}

/**
 * A user who "signed up with Google": NO local password. Needs the backend test-support routes (on in the dev compose stack, never in
 * production). Fails loudly — not silently skipped — when they are unavailable.
 */
export async function createGoogleOnlyUser(request: APIRequestContext): Promise<Session & { email: string }> {
  const email = `e2e+google-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@multihub.dev`;
  const res = await request.post(`${API_URL}/api/test-support/google-only-user`, { headers: { 'x-test-support-token': TEST_SUPPORT_TOKEN }, data: { email } });
  expect(res.ok(), `test-support route unavailable (${res.status()}). Start the stack with E2E_TEST_SUPPORT=true and a matching E2E_TEST_SUPPORT_TOKEN.`).toBeTruthy();
  return { email, ...(await res.json()) };
}

/** Seeds an already-issued session into a page's browser storage (same keys the app's token-storage uses). */
export async function seedBrowserSession(page: import('@playwright/test').Page, s: Session) {
  await page.addInitScript(([access, refresh, user]) => {
    try {
      if (sessionStorage.getItem('__e2e_session_seeded')) return;
      localStorage.setItem('accessToken', access); localStorage.setItem('refreshToken', refresh); localStorage.setItem('user', user);
      sessionStorage.setItem('__e2e_session_seeded', '1');
    } catch { /* storage unavailable */ }
  }, [s.accessToken, s.refreshToken, JSON.stringify(s.user)] as const);
}

/**
 * Creates a brand-new FREE course that is PUBLISHED: draft → basics → thumbnail → section+lesson → submit → admin approve.
 * Every call yields an isolated course with zero reviews, so review assertions never depend on seeded or shared data.
 */
export async function createPublishedFreeCourse(request: APIRequestContext, creatorToken: string, adminToken: string, titlePrefix = 'E2E reviewed course') {
  const { id, title, slug } = await createDraftCourse(request, creatorToken, titlePrefix);
  const patch = await request.patch(`${API_URL}/api/courses/${id}`, {
    headers: bearer(creatorToken),
    data: { subtitle: 'An isolated course for end-to-end tests', description: 'This course exists only for automated end-to-end tests and is created fresh for every test run.', category: 'Development', level: 'BEGINNER', language: 'en', priceCents: 0, learningOutcomes: ['Verify reviews end to end'] },
  });
  expect(patch.ok(), `course update failed: ${patch.status()} ${await patch.text()}`).toBeTruthy();
  const thumb = await request.post(`${API_URL}/api/courses/${id}/thumbnail`, { headers: bearer(creatorToken), multipart: { file: { name: 'cover.png', mimeType: 'image/png', buffer: ONE_PX_PNG } } });
  expect(thumb.ok(), `thumbnail failed: ${thumb.status()} ${await thumb.text()}`).toBeTruthy();
  await addSectionWithLesson(request, creatorToken, id);
  const submit = await request.post(`${API_URL}/api/courses/${id}/submit`, { headers: bearer(creatorToken) });
  expect(submit.ok(), `submit failed: ${submit.status()} ${await submit.text()}`).toBeTruthy();
  const approve = await request.patch(`${API_URL}/api/admin/courses/${id}/approve`, { headers: bearer(adminToken) });
  expect(approve.ok(), `approve failed: ${approve.status()} ${await approve.text()}`).toBeTruthy();
  return { id, title, slug };
}

export const enrollViaApi = (request: APIRequestContext, token: string, courseId: string) =>
  request.post(`${API_URL}/api/enrollments/${courseId}/enroll`, { headers: bearer(token) });

export const postReview = (request: APIRequestContext, token: string | null, courseId: string, rating: number, comment?: string) =>
  request.post(`${API_URL}/api/reviews`, { headers: token ? bearer(token) : {}, data: { courseId, rating, ...(comment ? { comment } : {}) } });
