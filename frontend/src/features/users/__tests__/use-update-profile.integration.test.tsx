import { act, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderHookWithProviders, testUser } from '@/shared/test-utils/render';
import { useUpdateProfile } from '../hooks/use-update-profile';

const API = 'http://api.test';
beforeEach(() => localStorage.clear());

describe('useUpdateProfile', () => {
  it('splits the name, saves it, refreshes the stored user and toasts', async () => {
    let body: unknown;
    server.use(http.patch(`${API}/api/auth/profile`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 'u1', email: 'a@b.co', firstName: 'Ada', lastName: 'King Lovelace', role: 'USER' }); }));
    const { result } = renderHookWithProviders(() => useUpdateProfile(), { user: testUser() });
    let ok = false;
    await act(async () => { ok = await result.current.save('  Ada  King Lovelace '); });
    expect(ok).toBe(true);
    expect(body).toEqual({ firstName: 'Ada', lastName: 'King Lovelace' });
    expect(JSON.parse(localStorage.getItem('user') ?? '{}').firstName).toBe('Ada');
    expect(await screen.findByText('Profile updated')).toBeInTheDocument();
  });
  it('shows the API error and returns false', async () => {
    server.use(http.patch(`${API}/api/auth/profile`, () => HttpResponse.json({ message: 'Name too long' }, { status: 400 })));
    const { result } = renderHookWithProviders(() => useUpdateProfile(), { user: testUser() });
    let ok = true;
    await act(async () => { ok = await result.current.save('x'); });
    expect(ok).toBe(false);
    expect(await screen.findByText('Name too long')).toBeInTheDocument();
  });
});
