import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { progressApi } from '../api/progress-api';

describe('progress api', () => {
  it.each([true, false])('setLessonCompleted posts { completed: %s } to the lesson endpoint', async (completed) => {
    let body: unknown; let path = '';
    server.use(http.post(`${API}/api/enrollments/e1/lessons/l1/complete`, async ({ request }) => { path = new URL(request.url).pathname; body = await request.json(); return HttpResponse.json({ completedLessonIds: completed ? ['l1'] : [] }, { status: 201 }); }));
    const res: any = await makeStore().dispatch(progressApi.endpoints.setLessonCompleted.initiate({ enrollmentId: 'e1', lessonId: 'l1', completed }));
    expect(path).toBe('/api/enrollments/e1/lessons/l1/complete');
    expect(body).toEqual({ completed });
    expect(res.data.completedLessonIds).toEqual(completed ? ['l1'] : []);
  });
  it('a 403 (not your enrollment) is returned as an error, not swallowed', async () => {
    server.use(http.post(`${API}/api/enrollments/e9/lessons/l1/complete`, () => HttpResponse.json({ message: 'Not your enrollment' }, { status: 403 })));
    const res: any = await makeStore().dispatch(progressApi.endpoints.setLessonCompleted.initiate({ enrollmentId: 'e9', lessonId: 'l1', completed: true }));
    expect(res.error).toMatchObject({ status: 403 });
  });
});
