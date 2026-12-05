import { act, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderHookWithProviders, testUser } from '@/shared/test-utils/render';
import { useSectionActions } from '../hooks/use-section-actions';

const API = 'http://api.test';
const setup = () => { const onChanged = jest.fn(); return { onChanged, ...renderHookWithProviders(() => useSectionActions('c1', onChanged), { user: testUser({ role: 'CREATOR' }) }) }; };

describe('useSectionActions', () => {
  it('creates a section with a trimmed title and notifies the parent', async () => {
    let body: unknown;
    server.use(http.post(`${API}/api/courses/c1/sections`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 's1' }, { status: 201 }); }));
    const { result, onChanged } = setup();
    let ok = false;
    await act(async () => { ok = await result.current.create('  Basics  '); });
    expect(ok).toBe(true);
    expect(body).toEqual({ title: 'Basics' });
    expect(onChanged).toHaveBeenCalled();
  });

  it('refuses an empty title without calling the API', async () => {
    const called = jest.fn();
    server.use(http.post(`${API}/api/courses/c1/sections`, () => { called(); return HttpResponse.json({}); }));
    const { result } = setup();
    await act(async () => { await result.current.create('   '); });
    expect(await screen.findByText('Give the section a title')).toBeInTheDocument();
    expect(called).not.toHaveBeenCalled();
  });

  it('renames and deletes through the section endpoints', async () => {
    const hits: string[] = [];
    server.use(
      http.patch(`${API}/api/courses/c1/sections/s1`, () => { hits.push('rename'); return HttpResponse.json({}); }),
      http.delete(`${API}/api/courses/c1/sections/s1`, () => { hits.push('delete'); return HttpResponse.json({}); }),
    );
    const { result } = setup();
    await act(async () => { await result.current.rename('s1', 'New name'); await result.current.remove('s1'); });
    expect(hits).toEqual(['rename', 'delete']);
    expect(await screen.findByText('Section deleted')).toBeInTheDocument();
  });
});
