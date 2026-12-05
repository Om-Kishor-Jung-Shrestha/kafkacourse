/**
 * RTK Query transport layer against MSW (node environment): headers, error shapes and the silent token refresh.
 * Named *-api.test.ts → runs in the "api" Jest project.
 */
import { http, HttpResponse } from 'msw';
import { authApi } from '@/features/auth/api/auth-api';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';
import { getErrorMessage, NETWORK_ERROR_MESSAGE } from '../api-error';

const API = 'http://api.test';
const store = new Map<string, string>();
const win = { dispatchEvent: () => true, addEventListener: () => undefined, removeEventListener: () => undefined, location: { pathname: '/dashboard', search: '?x=1', href: '' } };

beforeEach(() => {
  store.clear();
  win.location.href = '';
  Object.assign(globalThis, {
    window: win,
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)), removeItem: (k: string) => void store.delete(k) },
  });
});
afterAll(() => { delete (globalThis as any).window; delete (globalThis as any).localStorage; });

const getMe = () => makeStore().dispatch(authApi.endpoints.getMe.initiate(undefined, { forceRefetch: true }));

describe('base-api transport', () => {
  it('sends no Authorization header when signed out', async () => {
    let auth: string | null = 'unset';
    server.use(http.get(`${API}/api/auth/me`, ({ request }) => { auth = request.headers.get('authorization'); return HttpResponse.json({ id: 'u1' }); }));
    await getMe();
    expect(auth).toBeNull();
  });

  it('sends the stored access token as a Bearer header', async () => {
    store.set('accessToken', 'abc');
    let auth: string | null = null;
    server.use(http.get(`${API}/api/auth/me`, ({ request }) => { auth = request.headers.get('authorization'); return HttpResponse.json({ id: 'u1' }); }));
    await getMe();
    expect(auth).toBe('Bearer abc');
  });

  it('network failure → FETCH_ERROR, shown as "Cannot reach the server" (the message seen when Kong was down)', async () => {
    server.use(http.get(`${API}/api/auth/me`, () => HttpResponse.error()));
    const res = await getMe();
    expect(res.error).toMatchObject({ status: 'FETCH_ERROR' });
    expect(getErrorMessage(res.error)).toBe(NETWORK_ERROR_MESSAGE);
  });

  it('validation errors keep the server message array', async () => {
    server.use(http.post(`${API}/api/auth/register`, () => HttpResponse.json({ message: ['email must be an email', 'password too short'] }, { status: 400 })));
    const res = await makeStore().dispatch(authApi.endpoints.register.initiate({ email: 'x', password: 'y', firstName: 'z' }));
    expect(getErrorMessage((res as any).error)).toBe('email must be an email. password too short');
  });
});

describe('silent token refresh', () => {
  it('on 401 refreshes once, stores the new session and retries with the new token', async () => {
    store.set('accessToken', 'old');
    store.set('refreshToken', 'r1');
    server.use(
      http.get(`${API}/api/auth/me`, ({ request }) => (request.headers.get('authorization') === 'Bearer new' ? HttpResponse.json({ id: 'u1' }) : new HttpResponse(null, { status: 401 }))),
      http.post(`${API}/api/auth/refresh`, () => HttpResponse.json({ accessToken: 'new', refreshToken: 'r2', user: { id: 'u1' } })),
    );
    const res = await getMe();
    expect(res.data).toEqual({ id: 'u1' });
    expect(store.get('accessToken')).toBe('new');
    expect(store.get('refreshToken')).toBe('r2');
  });

  it('when the refresh is rejected: clears the session and redirects to /login?next=…', async () => {
    store.set('accessToken', 'old');
    store.set('refreshToken', 'dead');
    server.use(
      http.get(`${API}/api/auth/me`, () => HttpResponse.json({ message: 'Invalid or expired token' }, { status: 401 })),
      http.post(`${API}/api/auth/refresh`, () => new HttpResponse(null, { status: 401 })),
    );
    const res = await getMe();
    expect(res.error).toMatchObject({ status: 401 });
    expect(store.has('accessToken')).toBe(false);
    expect(win.location.href).toBe(`/login?next=${encodeURIComponent('/dashboard?x=1')}`);
  });

  it('a wrong-password 401 from /login is NOT treated as an expired session (no refresh attempt)', async () => {
    store.set('accessToken', 'stale');
    store.set('refreshToken', 'r1');
    let refreshed = false;
    server.use(
      http.post(`${API}/api/auth/login`, () => HttpResponse.json({ message: 'Invalid email or password' }, { status: 401 })),
      http.post(`${API}/api/auth/refresh`, () => { refreshed = true; return HttpResponse.json({}); }),
    );
    const res = await makeStore().dispatch(authApi.endpoints.login.initiate({ email: 'a@b.co', password: 'WrongPass1' }));
    expect(getErrorMessage((res as any).error)).toBe('Invalid email or password');
    expect(refreshed).toBe(false);
  });
});
