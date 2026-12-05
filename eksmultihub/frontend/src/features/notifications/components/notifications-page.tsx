'use client';
import { EmptyState, ErrorState, PageSpinner } from '@/shared/components/feedback';
import { PageHeader } from '@/shared/components/ui';
import { getErrorMessage } from '@/infrastructure/api';
import { countUnread, unreadLabel } from '../utils/notification.utils';
import { useGetNotificationsQuery, useMarkAllNotificationsReadMutation, useMarkNotificationReadMutation } from '../api/notification-api';
import { Icon, type IconName } from '@/shared/components/ui';
import { useToast } from '@/shared/components/feedback';
import { timeAgo } from '@/shared/lib/format';
import { useRequireAuth } from '@/features/auth';
const ICONS: Record<string, IconName> = {
  SYSTEM: 'info', COURSE_UPDATE: 'book', ENROLLMENT: 'checkCircle', PAYMENT: 'card', REVIEW: 'heart', PROMOTION: 'award',
};

export function NotificationsPage() {
  const { allowed } = useRequireAuth();
  const toast = useToast();
  const { data: items, error: queryError } = useGetNotificationsQuery(undefined, { skip: !allowed });
  const error = queryError ? getErrorMessage(queryError) : '';
  const [markOne] = useMarkNotificationReadMutation();
  const [markEvery] = useMarkAllNotificationsReadMutation();

  function markRead(id: string) { markOne(id); } // optimistic in the API slice; a failure rolls the row back

  async function markAll() {
    try {
      await markEvery().unwrap();
      toast.success('All notifications marked as read');
    } catch (e) { toast.error(getErrorMessage(e)); }
  }

  if (!allowed || (!items && !error)) return <PageSpinner />;
  const unread = countUnread(items);

  return (
    <div className="container-x py-10 max-w-3xl">
      <PageHeader title="Notifications" subtitle={unreadLabel(unread)} action={unread > 0 ? <button onClick={markAll} className="btn-outline">Mark all as read</button> : undefined} />
      {error && <ErrorState message={error} />}
      {items && items.length === 0 && <EmptyState icon="bell" title="No notifications yet" text="Enrollment, payment and review updates will appear here." />}
      <ul className="border border-border divide-y divide-border">
        {items?.map((n) => (
          <li key={n.id} className={`flex gap-4 p-4 ${n.isRead ? '' : 'bg-primary-soft/50'}`}>
            <span className="w-10 h-10 bg-white border border-border inline-flex items-center justify-center text-primary shrink-0"><Icon name={ICONS[n.type ?? ''] ?? 'bell'} size={18} /></span>
            <div className="flex-1 min-w-0">
              <p className="font-bold">{n.title}</p>
              <p className="text-sm text-ink-soft mt-0.5">{n.message}</p>
              <p className="text-xs text-ink-muted mt-1">{timeAgo(n.createdAt)}</p>
            </div>
            {!n.isRead && <button onClick={() => markRead(n.id)} className="text-xs font-bold text-primary hover:underline self-start shrink-0">Mark read</button>}
          </li>
        ))}
      </ul>
    </div>
  );
}
