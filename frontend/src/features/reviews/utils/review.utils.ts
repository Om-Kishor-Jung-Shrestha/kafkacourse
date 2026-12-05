import type { RatingBucket, RatingSummary, Review, ReviewStats } from '../types/review.types';

export const RATING_VALUES = [5, 4, 3, 2, 1] as const;

/** Average + per-star distribution for a course's reviews (drives the stars summary and the distribution bars). */
export function computeReviewStats(reviews: Review[] | null | undefined): ReviewStats {
  const list = reviews ?? [];
  const avg = list.length ? list.reduce((sum, r) => sum + r.rating, 0) / list.length : 0;
  return { reviews: list, avg, dist: RATING_VALUES.map((n) => ({ n, count: list.filter((r) => r.rating === n).length })) };
}

/** Share (0–1) of reviews with the given star count — the width of a distribution bar. */
export const bucketShare = (count: number, total: number): number => (total > 0 ? count / total : 0);

/** 5★ → 1★ buckets from the server's rating summary (the single source of truth for averages and counts). */
export const bucketsFromSummary = (summary: RatingSummary | null | undefined): RatingBucket[] => RATING_VALUES.map((n) => ({ n, count: summary?.distribution?.[String(n) as '1'] ?? 0 }));
