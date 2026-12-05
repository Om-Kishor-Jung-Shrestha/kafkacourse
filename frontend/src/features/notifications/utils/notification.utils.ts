import type { NotificationItem } from '../types/notification.types';

export const countUnread = (items: NotificationItem[] | null | undefined): number => (items ?? []).filter((n) => !n.isRead).length;

/** Newest first, limited (the header bell shows 5). */
export const mostRecent = (items: NotificationItem[] | null | undefined, limit = 5): NotificationItem[] =>
  [...(items ?? [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()).slice(0, limit);

/** "3 unread" / "You’re all caught up" — the page subtitle. */
export const unreadLabel = (unread: number): string => (unread ? `${unread} unread` : 'You\u2019re all caught up');
