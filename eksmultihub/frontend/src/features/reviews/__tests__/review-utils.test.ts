import { bucketShare, computeReviewStats } from '../utils/review.utils';

const r = (rating: number) => ({ id: String(Math.random()), rating, createdAt: '2026-01-01' });

describe('computeReviewStats', () => {
  it('averages ratings and counts each star bucket (5★ → 1★)', () => {
    const s = computeReviewStats([r(5), r(5), r(4), r(1)]);
    expect(s.avg).toBeCloseTo(3.75);
    expect(s.dist).toEqual([{ n: 5, count: 2 }, { n: 4, count: 1 }, { n: 3, count: 0 }, { n: 2, count: 0 }, { n: 1, count: 1 }]);
    expect(s.reviews).toHaveLength(4);
  });
  it('is all zeros (not NaN) without reviews', () => {
    for (const input of [[], null, undefined]) {
      const s = computeReviewStats(input as any);
      expect(s.avg).toBe(0);
      expect(s.dist.every((b) => b.count === 0)).toBe(true);
    }
  });
});

describe('bucketShare', () => {
  it('is a 0–1 share and safe for an empty total', () => {
    expect(bucketShare(1, 4)).toBe(0.25);
    expect(bucketShare(0, 0)).toBe(0);
  });
});

import { bucketsFromSummary } from '../utils/review.utils';

describe('bucketsFromSummary', () => {
  it('maps the server distribution to 5★ → 1★ buckets', () => {
    expect(bucketsFromSummary({ average: 4, count: 3, distribution: { '1': 0, '2': 0, '3': 1, '4': 0, '5': 2 } }).map((b) => b.count)).toEqual([2, 0, 1, 0, 0]);
  });
  it('is all zeros for a missing summary', () => {
    expect(bucketsFromSummary(undefined).every((b) => b.count === 0)).toBe(true);
  });
});
