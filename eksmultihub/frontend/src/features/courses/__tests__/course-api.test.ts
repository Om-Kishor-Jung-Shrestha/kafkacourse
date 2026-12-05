/** Course API endpoints against MSW (node). Named *-api.test.ts → "api" Jest project. */
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';
import { courseApi, toSearchQuery } from '../api/course-api';

const API = 'http://api.test';

describe('toSearchQuery', () => {
  it('drops undefined / empty values and encodes the rest', () => {
    expect(toSearchQuery({ page: 2, limit: 12, q: 'react hooks', category: '', level: undefined, maxPrice: 0 })).toBe('page=2&limit=12&q=react+hooks&maxPrice=0');
  });
});

describe('course endpoints', () => {
  it('searchCourses requests the built query and normalises a missing body', async () => {
    let url = '';
    server.use(http.get(`${API}/api/search/courses`, ({ request }) => { url = new URL(request.url).search; return HttpResponse.json(null); }));
    const res = await makeStore().dispatch(courseApi.endpoints.searchCourses.initiate({ q: 'x', sort: 'popular' }));
    expect(url).toBe('?q=x&sort=popular');
    expect(res.data).toEqual({ data: [], total: 0 });
  });

  it('rejectCourse sends the reason', async () => {
    let body: unknown;
    server.use(http.patch(`${API}/api/admin/courses/c1/reject`, async ({ request }) => { body = await request.json(); return HttpResponse.json({}); }));
    await makeStore().dispatch(courseApi.endpoints.rejectCourse.initiate({ id: 'c1', reason: 'Missing videos' }));
    expect(body).toEqual({ reason: 'Missing videos' });
  });

  it('unpublishCourse uses the backend archive endpoint', async () => {
    let hit = '';
    server.use(http.patch(`${API}/api/courses/c1/archive`, ({ request }) => { hit = `${request.method} ${new URL(request.url).pathname}`; return HttpResponse.json({}); }));
    await makeStore().dispatch(courseApi.endpoints.unpublishCourse.initiate('c1'));
    expect(hit).toBe('PATCH /api/courses/c1/archive');
  });

  it('getAdminCourses passes the optional status filter', async () => {
    let search = 'unset';
    server.use(http.get(`${API}/api/admin/courses`, ({ request }) => { search = new URL(request.url).search; return HttpResponse.json([]); }));
    await makeStore().dispatch(courseApi.endpoints.getAdminCourses.initiate('PUBLISHED'));
    expect(search).toBe('?status=PUBLISHED');
  });
});
