import type { CourseStatus, CreatorCourse } from '../types/course.types';
import { courseStatusInfo } from './course-status';

export const TABLE_PAGE_SIZE = 8;
export type StatusFilter = 'ALL' | CourseStatus;

export const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
  { value: 'ALL', label: 'All statuses' },
  { value: 'DRAFT', label: courseStatusInfo('DRAFT').label },
  { value: 'PENDING_REVIEW', label: courseStatusInfo('PENDING_REVIEW').label },
  { value: 'PUBLISHED', label: courseStatusInfo('PUBLISHED').label },
  { value: 'REJECTED', label: courseStatusInfo('REJECTED').label },
  { value: 'ARCHIVED', label: courseStatusInfo('ARCHIVED').label },
];

/** Case-insensitive title search + status filter. */
export function filterCourses(courses: CreatorCourse[], q: string, status: StatusFilter): CreatorCourse[] {
  const needle = q.trim().toLowerCase();
  return courses.filter((c) => (status === 'ALL' || c.status === status) && (!needle || c.title.toLowerCase().includes(needle)));
}

export function paginate<T>(items: T[], page: number, size = TABLE_PAGE_SIZE): { rows: T[]; totalPages: number; page: number } {
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const safe = Math.min(Math.max(1, page), totalPages);
  return { rows: items.slice((safe - 1) * size, safe * size), totalPages, page: safe };
}

export const lessonCount = (c: CreatorCourse): number => (c.sections ?? []).reduce((a: number, s: any) => a + (s.lessons?.length ?? 0), 0);
