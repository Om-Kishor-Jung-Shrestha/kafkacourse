import { baseApi } from '@/infrastructure/api/base-api';
import type { NotificationItem } from '../types/notification.types';

export const notificationApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getNotifications: build.query<NotificationItem[], void>({
      query: () => '/api/notifications',
      providesTags: ['Notification'],
    }),
    getUnreadCount: build.query<{ count: number }, void>({
      query: () => '/api/notifications/unread-count',
      providesTags: ['Notification'],
    }),
    markNotificationRead: build.mutation<unknown, string>({
      query: (id) => ({ url: `/api/notifications/${id}/read`, method: 'PATCH' }),
      async onQueryStarted(id, { dispatch, queryFulfilled }) {
        const patch = dispatch(notificationApi.util.updateQueryData('getNotifications', undefined, (d) => { const n = d.find((x) => x.id === id); if (n) n.isRead = true; }));
        try { await queryFulfilled; } catch { patch.undo(); }
      },
      invalidatesTags: ['Notification'],
    }),
    markAllNotificationsRead: build.mutation<unknown, void>({
      query: () => ({ url: '/api/notifications/read-all', method: 'PATCH' }),
      invalidatesTags: ['Notification'],
    }),
  }),
});

export const { useGetNotificationsQuery, useGetUnreadCountQuery, useMarkNotificationReadMutation, useMarkAllNotificationsReadMutation } = notificationApi;
