'use client';
import Link from 'next/link';
import { mostRecent, useGetNotificationsQuery, useUnreadCount } from '@/features/notifications';

import { Icon } from '@/shared/components/ui';
import { timeAgo } from '@/shared/lib/format';

/** Header bell: unread badge + a dropdown with the 5 most recent notifications (fetched only while it is open). */
export function NotificationBell({ open, onToggle, onClose }: { open: boolean; onToggle: () => void; onClose: () => void }) {
  const unread = useUnreadCount();
  const { data } = useGetNotificationsQuery(undefined, { skip: !open });
  const recent = mostRecent(data, 5);
  return (
    <div className="relative">
      <button onClick={onToggle} className="relative p-2.5 hover:bg-surface rounded-full" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open}>
        <Icon name="bell" size={22} />
        {unread > 0 && <span className="absolute top-1 right-0.5 min-w-[18px] h-[18px] px-1 bg-accent text-white text-[10px] font-bold rounded-full inline-flex items-center justify-center">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-[340px] max-w-[92vw] bg-white border border-border shadow-pop animate-fadeIn z-50">
          <div className="px-4 py-3 border-b border-border font-bold flex justify-between">Notifications
            <Link href="/notifications" onClick={onClose} className="text-primary text-sm hover:underline">See all</Link>
          </div>
          {recent.length === 0 ? <p className="p-6 text-sm text-ink-muted text-center">You&apos;re all caught up.</p> : (
            <ul className="max-h-80 overflow-y-auto divide-y divide-border">
              {recent.map((n) => (
                <li key={n.id} className={`px-4 py-3 text-sm ${n.isRead ? '' : 'bg-primary-soft/50'}`}>
                  <p className="font-bold">{n.title}</p>
                  <p className="text-ink-muted line-clamp-2">{n.message}</p>
                  <p className="text-xs text-ink-muted mt-1">{timeAgo(n.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
