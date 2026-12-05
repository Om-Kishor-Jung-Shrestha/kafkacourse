import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { navigationApi } from '../api/navigation-api';

describe('navigation api', () => {
  it('getSearchSuggestions encodes the query', async () => {
    let search = '';
    let q: string | null = null;
    server.use(http.get(`${API}/api/search/suggestions`, ({ request }) => { const url = new URL(request.url); search = url.search; q = url.searchParams.get('q'); return HttpResponse.json([{ id: '1', slug: 'react', title: 'React' }]); }));
    const res = await makeStore().dispatch(navigationApi.endpoints.getSearchSuggestions.initiate('c# & rust'));
    expect(q).toBe('c# & rust'); // decoded value survives the round trip
    expect(search).not.toContain('&rust'); // a raw & must be percent-encoded, otherwise it would split the query string
    expect(res.data).toEqual([{ id: '1', slug: 'react', title: 'React' }]);
  });
});
