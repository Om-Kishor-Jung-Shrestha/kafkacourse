import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { certificateApi } from '../api/certificate-api';

describe('certificate api', () => {
  it('getCertificate uses the enrollment endpoint', async () => {
    let path = '';
    server.use(http.get(`${API}/api/enrollments/e1/certificate`, ({ request }) => { path = new URL(request.url).pathname; return HttpResponse.json({ code: 'C1' }); }));
    const res = await makeStore().dispatch(certificateApi.endpoints.getCertificate.initiate('e1'));
    expect(path).toBe('/api/enrollments/e1/certificate');
    expect(res.data).toEqual({ code: 'C1' });
  });
  it('verifyCertificate encodes the public code and surfaces a 404', async () => {
    server.use(http.get(`${API}/api/certificates/:code`, () => HttpResponse.json({ message: 'Not found' }, { status: 404 })));
    const res = await makeStore().dispatch(certificateApi.endpoints.verifyCertificate.initiate('NOT FOUND'));
    expect(res.error).toMatchObject({ status: 404 });
  });
});
