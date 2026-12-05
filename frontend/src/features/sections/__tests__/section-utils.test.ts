import { countLessons, deleteSectionPrompt, sectionSeconds, totalSeconds } from '../utils/section.utils';

const sections = [{ lessons: [{ durationSeconds: 60 }, { durationSeconds: 90 }] }, { lessons: [{ durationSeconds: null }, {}] }, { lessons: [] }];

describe('section utils', () => {
  it('countLessons sums across sections and tolerates null', () => { expect(countLessons(sections)).toBe(4); expect(countLessons(null)).toBe(0); });
  it('sectionSeconds / totalSeconds ignore missing durations', () => {
    expect(sectionSeconds(sections[0])).toBe(150);
    expect(sectionSeconds(sections[1])).toBe(0);
    expect(totalSeconds(sections)).toBe(150);
    expect(totalSeconds(undefined)).toBe(0);
  });
  it('deleteSectionPrompt names the section and pluralises lessons', () => {
    expect(deleteSectionPrompt({ title: 'Intro', lessons: [{ id: 'a', title: 'x' }] })).toBe('Delete section “Intro” and its 1 lesson?');
    expect(deleteSectionPrompt({ title: 'Intro', lessons: [] })).toBe('Delete section “Intro” and its 0 lessons?');
  });
});
