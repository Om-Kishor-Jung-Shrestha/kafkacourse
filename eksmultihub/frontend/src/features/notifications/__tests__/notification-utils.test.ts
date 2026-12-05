import { countUnread, mostRecent, unreadLabel } from '../utils/notification.utils';

const n = (id: string, isRead: boolean, createdAt: string) => ({ id, title: id, isRead, createdAt });

describe('notification utils', () => {
  const list = [n('old', true, '2026-01-01T00:00:00Z'), n('new', false, '2026-03-01T00:00:00Z'), n('mid', false, '2026-02-01T00:00:00Z')];
  it('countUnread', () => { expect(countUnread(list)).toBe(2); expect(countUnread(undefined)).toBe(0); });
  it('mostRecent sorts newest first without mutating the input and respects the limit', () => {
    expect(mostRecent(list, 2).map((x) => x.id)).toEqual(['new', 'mid']);
    expect(list[0].id).toBe('old');
    expect(mostRecent(null)).toEqual([]);
  });
  it('unreadLabel', () => { expect(unreadLabel(3)).toBe('3 unread'); expect(unreadLabel(0)).toBe('You’re all caught up'); });
});
