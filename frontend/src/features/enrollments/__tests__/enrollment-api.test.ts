import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { enrollmentApi } from '../api/enrollment-api';

describe('enrollment api', () => {
  it('enrollInCourse posts to the course enroll endpoint and returns the enrollment', async () => {
    let hit = '';
    server.use(http.post(`${API}/api/enrollments/c1/enroll`, ({ request }) => { hit = `${request.method} ${new URL(request.url).pathname}`; return HttpResponse.json({ id: 'e1', courseId: 'c1' }, { status: 201 }); }));
    const res = await makeStore().dispatch(enrollmentApi.endpoints.enrollInCourse.initiate('c1'));
    expect(hit).toBe('POST /api/enrollments/c1/enroll');
    expect((res as any).data).toMatchObject({ id: 'e1' });
  });
  it('a duplicate enrollment (409) keeps the server message', async () => {
    server.use(http.post(`${API}/api/enrollments/c1/enroll`, () => HttpResponse.json({ message: 'Already enrolled' }, { status: 409 })));
    const res: any = await makeStore().dispatch(enrollmentApi.endpoints.enrollInCourse.initiate('c1'));
    expect(res.error).toMatchObject({ status: 409, data: { message: 'Already enrolled' } });
  });
  it('getMyEnrollments reads /api/enrollments/me', async () => {
    server.use(http.get(`${API}/api/enrollments/me`, () => HttpResponse.json([{ id: 'e1' }])));
    const res = await makeStore().dispatch(enrollmentApi.endpoints.getMyEnrollments.initiate());
    expect(res.data).toEqual([{ id: 'e1' }]);
  });
});
