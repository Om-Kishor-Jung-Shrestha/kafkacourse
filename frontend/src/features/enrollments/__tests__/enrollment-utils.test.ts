import { ENROLLMENT_TABS, enrollmentStats, filterEnrollments, isCompleted, pickResume } from '../utils/enrollment.utils';

const e = (id: string, status: string, title: string, extra: Record<string, unknown> = {}) => ({ id, courseId: id, status, course: { id, title, slug: id }, ...extra }) as any;
const list = [e('1', 'ACTIVE', 'React Basics', { progress: 0.5, completedCount: 3 }), e('2', 'COMPLETED', 'Python', { completedCount: 10 }), e('3', 'ACTIVE', 'Go', { progress: 0 }), e('4', 'REFUNDED', 'Rust')];

describe('enrollment utils', () => {
  it('tabs', () => expect(ENROLLMENT_TABS).toEqual(['all', 'progress', 'completed']));
  it('isCompleted', () => { expect(isCompleted({ status: 'COMPLETED' })).toBe(true); expect(isCompleted({ status: 'ACTIVE' })).toBe(false); });
  it('enrollmentStats counts totals, completed, in-progress and finished lessons', () => {
    expect(enrollmentStats(list)).toEqual({ total: 4, completed: 1, inProgress: 3, lessons: 13 });
    expect(enrollmentStats(null)).toEqual({ total: 0, completed: 0, inProgress: 0, lessons: 0 });
  });
  it('filterEnrollments applies the tab and a case-insensitive title search', () => {
    expect(filterEnrollments(list, 'progress', '').map((x) => x.id)).toEqual(['1', '3', '4']);
    expect(filterEnrollments(list, 'completed', '').map((x) => x.id)).toEqual(['2']);
    expect(filterEnrollments(list, 'all', ' PYTH ').map((x) => x.id)).toEqual(['2']);
  });
  it('pickResume prefers an unfinished course with progress and never a refunded / completed one', () => {
    expect(pickResume(list)?.id).toBe('1');
    expect(pickResume([e('4', 'REFUNDED', 'x'), e('2', 'COMPLETED', 'y')])).toBeUndefined();
    expect(pickResume(null)).toBeUndefined();
  });
});
