import type { CreatorCourse } from '../types/course.types';
import { filterCourses, lessonCount, paginate } from '../utils/course-table';

const c = (id: string, title: string, status: CreatorCourse['status'], extra: Partial<CreatorCourse> = {}): CreatorCourse => ({ id, title, slug: id, priceCents: 0, status, ...extra });
const courses = [c('1', 'React Basics', 'DRAFT'), c('2', 'Advanced React', 'PUBLISHED'), c('3', 'Python', 'PUBLISHED'), c('4', 'Go', 'REJECTED')];

describe('filterCourses', () => {
  it('filters by status', () => expect(filterCourses(courses, '', 'PUBLISHED').map((x) => x.id)).toEqual(['2', '3']));
  it('searches titles case-insensitively and ignores surrounding spaces', () => expect(filterCourses(courses, '  react ', 'ALL').map((x) => x.id)).toEqual(['1', '2']));
  it('combines both filters', () => expect(filterCourses(courses, 'react', 'PUBLISHED').map((x) => x.id)).toEqual(['2']));
});

describe('paginate', () => {
  const items = Array.from({ length: 20 }, (_, i) => i);
  it('slices pages and reports the page count', () => {
    expect(paginate(items, 1, 8)).toMatchObject({ rows: items.slice(0, 8), totalPages: 3, page: 1 });
    expect(paginate(items, 3, 8).rows).toEqual([16, 17, 18, 19]);
  });
  it('clamps out-of-range pages and handles empty lists', () => {
    expect(paginate(items, 99, 8).page).toBe(3);
    expect(paginate(items, 0, 8).page).toBe(1);
    expect(paginate([], 1, 8)).toEqual({ rows: [], totalPages: 1, page: 1 });
  });
});

describe('lessonCount', () => {
  it('sums lessons across sections', () => expect(lessonCount(c('1', 't', 'DRAFT', { sections: [{ lessons: [1, 2] }, { lessons: [3] }] }))).toBe(3));
  it('is 0 without sections', () => expect(lessonCount(c('1', 't', 'DRAFT'))).toBe(0));
});
