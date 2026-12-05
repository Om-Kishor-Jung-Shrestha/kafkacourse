import type { Enrollment } from '../types/enrollment.types';

export type EnrollmentTab = 'all' | 'progress' | 'completed';
export const ENROLLMENT_TABS: EnrollmentTab[] = ['all', 'progress', 'completed'];

export interface EnrollmentStats { total: number; completed: number; inProgress: number; lessons: number }

export const isCompleted = (e: Pick<Enrollment, 'status'>): boolean => e.status === 'COMPLETED';

export function enrollmentStats(list: Enrollment[] | null | undefined): EnrollmentStats {
  const items = list ?? [];
  const completed = items.filter(isCompleted).length;
  return { total: items.length, completed, inProgress: items.length - completed, lessons: items.reduce((n, e) => n + (e.completedCount ?? 0), 0) };
}

/** My Courses: tab (all / in progress / completed) + title search. */
export function filterEnrollments(list: Enrollment[] | null | undefined, tab: EnrollmentTab, query: string): Enrollment[] {
  let items = list ?? [];
  if (tab === 'progress') items = items.filter((e) => !isCompleted(e));
  if (tab === 'completed') items = items.filter(isCompleted);
  const needle = query.trim().toLowerCase();
  return needle ? items.filter((e) => e.course?.title?.toLowerCase().includes(needle)) : items;
}

/** The "Continue learning" pick: an unfinished, non-refunded course — ones with progress first. */
export function pickResume(list: Enrollment[] | null | undefined): Enrollment | undefined {
  const open = (list ?? []).filter((e) => e.status !== 'COMPLETED' && e.status !== 'REFUNDED');
  return [...open].sort((a, b) => (b.progress > 0 ? 1 : 0) - (a.progress > 0 ? 1 : 0))[0];
}
