import { creatorShare, hasRevenue, shareColumnLabel, toChartData } from '../utils/analytics.utils';

describe('analytics utils', () => {
  it('toChartData maps months to chart points and tolerates missing data', () => {
    expect(toChartData([{ month: 'Jan', revenueCents: 500 }, { month: 'Feb', revenueCents: 0 }])).toEqual([{ label: 'Jan', value: 500 }, { label: 'Feb', value: 0 }]);
    expect(toChartData(undefined)).toEqual([]);
  });
  it('creatorShare applies the platform commission and rounds to cents', () => {
    expect(creatorShare(1000, 30)).toBe(700);
    expect(creatorShare(999, 30)).toBe(699);
    expect(creatorShare(1000, 0)).toBe(1000);
  });
  it('shareColumnLabel shows the creator percentage', () => expect(shareColumnLabel(30)).toBe('Your share (70%)'));
  it('hasRevenue is true only when some month earned something', () => {
    expect(hasRevenue([{ month: 'Jan', revenueCents: 0 }])).toBe(false);
    expect(hasRevenue([{ month: 'Jan', revenueCents: 1 }])).toBe(true);
    expect(hasRevenue(undefined)).toBe(false);
  });
});
