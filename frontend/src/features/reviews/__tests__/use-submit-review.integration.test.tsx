import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderHookWithProviders, testUser } from '@/shared/test-utils/render';
import { useSubmitReview } from '../hooks/use-submit-review';

const API = 'http://api.test';

describe('useSubmitReview', () => {
  it('posts a valid review and reports success', async () => {
    let body: unknown;
    server.use(http.post(`${API}/api/reviews`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 'r1' }, { status: 201 }); }));
    const { result } = renderHookWithProviders(() => useSubmitReview(), { user: testUser() });
    let ok = false;
    await act(async () => { ok = await result.current.submit('c1', 5, '  Great  '); });
    expect(ok).toBe(true);
    expect(body).toEqual({ courseId: 'c1', rating: 5, comment: 'Great' });
    expect(await screen.findByText('Thanks for your review!')).toBeInTheDocument();
  });

  it('blocks an invalid rating before any request', async () => {
    const called = jest.fn();
    server.use(http.post(`${API}/api/reviews`, () => { called(); return HttpResponse.json({}); }));
    const { result } = renderHookWithProviders(() => useSubmitReview(), { user: testUser() });
    let ok = true;
    await act(async () => { ok = await result.current.submit('c1', 0, ''); });
    expect(ok).toBe(false);
    expect(await screen.findByText('Choose a star rating')).toBeInTheDocument();
    expect(called).not.toHaveBeenCalled();
  });

  it('shows the server error (e.g. not enrolled)', async () => {
    server.use(http.post(`${API}/api/reviews`, () => HttpResponse.json({ message: 'Enroll first' }, { status: 403 })));
    const { result } = renderHookWithProviders(() => useSubmitReview(), { user: testUser() });
    await act(async () => { await result.current.submit('c1', 4, ''); });
    await waitFor(() => expect(screen.getByText('Enroll first')).toBeInTheDocument());
  });
});
