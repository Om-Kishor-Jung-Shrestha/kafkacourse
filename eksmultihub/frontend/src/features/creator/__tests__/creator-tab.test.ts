import { CREATOR_TABS, parseCreatorTab } from '../hooks/use-creator-tab';

describe('parseCreatorTab', () => {
  it('exposes the three dashboard tabs in order', () => expect([...CREATOR_TABS]).toEqual(['courses', 'sales', 'payouts']));
  it.each([['sales', 'sales'], ['payouts', 'payouts'], ['courses', 'courses']])('%s → %s', (v, out) => expect(parseCreatorTab(v)).toBe(out));
  it.each([[null], [undefined], [''], ['hack'], ['SALES']])('%p falls back to the General Courses tab', (v) => expect(parseCreatorTab(v as string)).toBe('courses'));
});
