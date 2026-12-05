import { flattenLessons, initialOpenSections, isFinished, nextLessonId, progressFraction, startLessonId } from '../utils/player.utils';

const l = (id: string) => ({ id, title: id, durationSeconds: 10 });
const sections = [{ id: 's1', lessons: [l('a'), l('b')] }, { id: 's2', lessons: [l('c')] }];
const lessons = flattenLessons(sections);

describe('player utils', () => {
  it('flattenLessons keeps section order', () => { expect(lessons.map((x) => x.id)).toEqual(['a', 'b', 'c']); expect(flattenLessons(null)).toEqual([]); });
  it('progressFraction / isFinished', () => {
    expect(progressFraction(1, 4)).toBe(0.25);
    expect(progressFraction(0, 0)).toBe(0);
    expect(isFinished(3, 3)).toBe(true);
    expect(isFinished(2, 3)).toBe(false);
    expect(isFinished(0, 0)).toBe(false);
  });
  it('startLessonId: ?lesson= first, else the first unfinished, else the first', () => {
    expect(startLessonId(lessons, ['a'], 'c')).toBe('c');
    expect(startLessonId(lessons, ['a'], 'nope')).toBe('b');
    expect(startLessonId(lessons, ['a', 'b', 'c'], null)).toBe('a');
    expect(startLessonId([], [], null)).toBeNull();
  });
  it('nextLessonId stops at the end', () => { expect(nextLessonId(lessons, 'a')).toBe('b'); expect(nextLessonId(lessons, 'c')).toBeNull(); expect(nextLessonId(lessons, 'zzz')).toBeNull(); });
  it('initialOpenSections opens only the section with the current lesson', () => expect(initialOpenSections(sections, 'c')).toEqual({ s1: false, s2: true }));
});
