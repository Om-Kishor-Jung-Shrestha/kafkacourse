/** A review as the PUBLIC API returns it — never carries the reviewer's id or e-mail. */
export interface Review {
  id: string;
  rating: number;
  comment?: string | null;
  createdAt: string;
  updatedAt?: string;
  user?: { firstName?: string | null; lastName?: string | null; avatarUrl?: string | null };
}

export interface RatingBucket { n: number; count: number }

export interface RatingSummary {
  average: number;
  count: number;
  distribution: Record<'1' | '2' | '3' | '4' | '5', number>;
}

export interface ReviewPage {
  items: Review[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  summary: RatingSummary;
}

export type ReviewSort = 'newest' | 'oldest' | 'highest' | 'lowest';
export type EligibilityReason = 'ELIGIBLE' | 'ALREADY_REVIEWED' | 'COURSE_UNAVAILABLE' | 'NOT_ENROLLED' | 'ENROLLMENT_INACTIVE' | 'PURCHASE_REQUIRED';
export interface ReviewEligibility { eligible: boolean; reason: EligibilityReason }

export interface ReviewStats {
  reviews: Review[];
  /** Mean rating, 0 when there are no reviews. */
  avg: number;
  /** 5★ → 1★ counts. */
  dist: RatingBucket[];
}
