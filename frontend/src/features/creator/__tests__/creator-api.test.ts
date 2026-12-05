import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { creatorApi } from '../api/creator-api';

describe('creator api', () => {
  it('removePromoVideo sends DELETE /api/courses/:id/promo-video', async () => {
    let hit = '';
    server.use(http.delete(`${API}/api/courses/c1/promo-video`, ({ request }) => { hit = `${request.method} ${new URL(request.url).pathname}`; return HttpResponse.json({}); }));
    await makeStore().dispatch(creatorApi.endpoints.removePromoVideo.initiate('c1'));
    expect(hit).toBe('DELETE /api/courses/c1/promo-video');
  });
});
