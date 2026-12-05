import { waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderHookWithProviders, testUser } from '@/shared/test-utils/render';
import { usePlayerData } from '../hooks/use-player-data';

const API = 'http://api.test';
const payload = (mode: string) => ({ mode, enrollment: null, course: { id: 'c1', title: 'T', slug: 't', sections: [] }, completedLessonIds: [] });

describe('usePlayerData makes exactly ONE request, to the right endpoint', () => {
  it('preview source → /api/courses/:id/player only', async () => {
    const learn = jest.fn();
    server.use(
      http.get(`${API}/api/courses/c1/player`, () => HttpResponse.json(payload('preview'))),
      http.get(`${API}/api/enrollments/:id/learn`, () => { learn(); return HttpResponse.json(payload('learn')); }),
    );
    const { result } = renderHookWithProviders(() => usePlayerData({ mode: 'preview', courseId: 'c1' }, true), { user: testUser({ role: 'CREATOR' }) });
    await waitFor(() => expect(result.current.data?.mode).toBe('preview'));
    expect(result.current.preview).toBe(true);
    expect(learn).not.toHaveBeenCalled();
  });

  it('learn source → /api/enrollments/:id/learn only', async () => {
    const preview = jest.fn();
    server.use(
      http.get(`${API}/api/enrollments/e1/learn`, () => HttpResponse.json(payload('learn'))),
      http.get(`${API}/api/courses/:id/player`, () => { preview(); return HttpResponse.json(payload('preview')); }),
    );
    const { result } = renderHookWithProviders(() => usePlayerData({ mode: 'learn', enrollmentId: 'e1' }, true), { user: testUser() });
    await waitFor(() => expect(result.current.data?.mode).toBe('learn'));
    expect(preview).not.toHaveBeenCalled();
  });

  it('maps a 403 to a readable error and makes no request while disabled', async () => {
    server.use(http.get(`${API}/api/courses/c1/player`, () => HttpResponse.json({ message: 'You can only preview your own courses' }, { status: 403 })));
    const { result } = renderHookWithProviders(() => usePlayerData({ mode: 'preview', courseId: 'c1' }, true), { user: testUser() });
    await waitFor(() => expect(result.current.error).toBe('You can only preview your own courses'));
    const idle = renderHookWithProviders(() => usePlayerData({ mode: 'preview', courseId: 'c1' }, false), { user: testUser() });
    expect(idle.result.current.data).toBeNull();
  });
});
