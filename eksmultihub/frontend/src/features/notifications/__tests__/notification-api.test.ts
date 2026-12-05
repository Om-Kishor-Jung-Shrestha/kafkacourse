import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { notificationApi } from '../api/notification-api';

describe('notification api', () => {
  it('markNotificationRead PATCHes the notification and optimistically flips it in the cache', async () => {
    let patched = '';
    server.use(
      // stateful, like the real API: after the PATCH the refetch (tag invalidation) also reports it as read
      http.get(`${API}/api/notifications`, () => HttpResponse.json([{ id: 'n1', title: 'Hi', isRead: patched !== '', createdAt: '2026-01-01' }])),
      http.patch(`${API}/api/notifications/n1/read`, ({ request }) => { patched = new URL(request.url).pathname; return HttpResponse.json({}); }),
    );
    const store = makeStore();
    await store.dispatch(notificationApi.endpoints.getNotifications.initiate());
    await store.dispatch(notificationApi.endpoints.markNotificationRead.initiate('n1'));
    expect(patched).toBe('/api/notifications/n1/read');
    expect(notificationApi.endpoints.getNotifications.select()(store.getState() as any).data?.[0].isRead).toBe(true);
  });

  it('a failed mark-read rolls the optimistic change back', async () => {
    server.use(
      http.get(`${API}/api/notifications`, () => HttpResponse.json([{ id: 'n1', title: 'Hi', isRead: false, createdAt: '2026-01-01' }])),
      http.patch(`${API}/api/notifications/n1/read`, () => HttpResponse.json({ message: 'boom' }, { status: 500 })),
    );
    const store = makeStore();
    await store.dispatch(notificationApi.endpoints.getNotifications.initiate());
    await store.dispatch(notificationApi.endpoints.markNotificationRead.initiate('n1'));
    expect(notificationApi.endpoints.getNotifications.select()(store.getState() as any).data?.[0].isRead).toBe(false);
  });
});
