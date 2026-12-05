import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { analyticsApi } from '../api/analytics-api';

describe('analytics api', () => {
  it.each([
    ['getCreatorAnalytics', '/api/analytics/creator'],
    ['getCreatorSales', '/api/analytics/creator/sales'],
    ['getAdminAnalytics', '/api/analytics/admin'],
  ] as const)('%s requests %s', async (endpoint, path) => {
    let hit = '';
    server.use(http.get(`${API}${path}`, ({ request }) => { hit = new URL(request.url).pathname; return HttpResponse.json({ ok: true }); }));
    const res = await makeStore().dispatch((analyticsApi.endpoints as any)[endpoint].initiate());
    expect(hit).toBe(path);
    expect(res.data).toEqual({ ok: true });
  });
});
