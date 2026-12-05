'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Avatar, StarInput, Stars } from '@/shared/components/ui';
import { fullName, timeAgo } from '@/shared/lib/format';
import { useGetCourseReviewsQuery, useGetMyReviewQuery, useGetReviewEligibilityQuery } from '../api/review-api';
import { useManageReview, useSubmitReview } from '../hooks/use-submit-review';
import type { EligibilityReason, ReviewSort } from '../types/review.types';
import { bucketShare, bucketsFromSummary } from '../utils/review.utils';

const PAGE_SIZE = 5;

/** Why a signed-in learner cannot review yet — shown instead of the form. */
const BLOCKED_COPY: Partial<Record<EligibilityReason, string>> = {
  NOT_ENROLLED: 'Enroll in this course to leave a review.',
  PURCHASE_REQUIRED: 'Purchase this course to leave a review.',
  ENROLLMENT_INACTIVE: 'Your access to this course has ended, so you can no longer review it.',
  COURSE_UNAVAILABLE: 'This course is not open for reviews.',
};

/**
 * Rating summary + paged reviews + (when the SERVER says the learner is eligible) the review form, and edit/delete for their own review.
 * Eligibility always comes from the API (enrollment + purchase), never from a client-side guess.
 */
export function ReviewsSection({ course, user, onChanged }: { course: any; user: any; onChanged?: () => void }) {
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<ReviewSort>('newest');
  const list = useGetCourseReviewsQuery({ courseId: course.id, page, pageSize: PAGE_SIZE, sort });
  const eligibility = useGetReviewEligibilityQuery(course.id, { skip: !user });
  const mine = useGetMyReviewQuery(course.id, { skip: !user });

  // The list response carries a fresh summary after every create / edit / delete; the landing payload covers the first paint.
  const summary = list.data?.summary ?? course.ratingSummary ?? { average: 0, count: 0, distribution: { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 } };
  const buckets = bucketsFromSummary(summary);
  const myReview = mine.data?.review ?? null;
  const totalPages = list.data?.totalPages ?? 1;

  return (
    <section id="reviews" aria-labelledby="reviews-title">
      <h2 id="reviews-title" className="text-2xl font-bold mb-4">Student feedback</h2>

      {summary.count > 0 ? (
        <div className="flex flex-wrap gap-8 items-center mb-6" data-testid="rating-summary">
          <div className="text-center">
            <p className="text-6xl font-bold text-amber-700" data-testid="rating-average">{summary.average.toFixed(1)}</p>
            <Stars value={summary.average} size={16} />
            <p className="text-sm font-bold text-amber-700 mt-1"><span data-testid="rating-count">{summary.count}</span> {summary.count === 1 ? 'rating' : 'ratings'}</p>
          </div>
          <div className="flex-1 min-w-[220px] space-y-1.5">
            {buckets.map((d) => (
              <div key={d.n} className="flex items-center gap-3 text-sm">
                <div className="flex-1 h-2.5 bg-gray-200"><div className="h-full bg-ink-muted" style={{ width: `${bucketShare(d.count, summary.count) * 100}%` }} /></div>
                <span className="w-14 text-primary">{d.n} stars</span>
                <span className="w-10 text-ink-muted text-right">{Math.round(bucketShare(d.count, summary.count) * 100)}%</span>
              </div>
            ))}
          </div>
        </div>
      ) : <p className="text-ink-muted text-sm mb-4" data-testid="no-reviews">No reviews yet.</p>}

      {!user && <p className="text-sm text-ink-muted mb-4"><Link href={`/login?next=/courses/${course.slug}`} className="text-primary font-bold hover:underline">Log in</Link> and enroll to leave a review.</p>}

      {user && myReview && <MyReview review={myReview} courseId={course.id} onChanged={() => { setPage(1); onChanged?.(); }} />}

      {user && !myReview && eligibility.data?.eligible && <ReviewForm courseId={course.id} onDone={() => { setPage(1); onChanged?.(); }} />}

      {user && !myReview && eligibility.data && !eligibility.data.eligible && BLOCKED_COPY[eligibility.data.reason] && (
        <p className="text-sm text-ink-muted mb-4" data-testid="review-blocked">{BLOCKED_COPY[eligibility.data.reason]}</p>
      )}

      {summary.count > 1 && (
        <div className="flex items-center gap-2 mb-2">
          <label htmlFor="review-sort" className="text-sm text-ink-muted">Sort by</label>
          <select id="review-sort" value={sort} onChange={(e) => { setSort(e.target.value as ReviewSort); setPage(1); }} className="input w-auto py-1 text-sm">
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="highest">Highest rated</option>
            <option value="lowest">Lowest rated</option>
          </select>
        </div>
      )}

      {list.isError && <p role="alert" className="text-sm text-error">Reviews could not be loaded. <button className="underline" onClick={() => list.refetch()}>Try again</button></p>}

      <ul className="divide-y divide-border" data-testid="review-list">
        {(list.data?.items ?? []).map((r) => (
          <li key={r.id} className="py-5 flex gap-4" data-testid="review-item">
            <Avatar user={r.user} size={44} />
            <div>
              <p className="font-bold">{fullName(r.user) || 'Anonymous'}</p>
              <div className="flex items-center gap-2 mt-0.5"><Stars value={r.rating} /><span className="text-xs text-ink-muted">{timeAgo(r.createdAt)}</span></div>
              {r.comment && <p className="text-sm mt-2 text-ink-soft whitespace-pre-line">{r.comment}</p>}
            </div>
          </li>
        ))}
      </ul>

      {totalPages > 1 && (
        <nav className="flex items-center gap-3 mt-4" aria-label="Review pages">
          <button className="btn-outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="text-sm text-ink-muted" data-testid="review-page">Page {page} of {totalPages}</span>
          <button className="btn-outline" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}

function ReviewForm({ courseId, onDone }: { courseId: string; onDone: () => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const { submit, busy } = useSubmitReview();
  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (await submit(courseId, rating, comment)) { setComment(''); onDone(); }
  }
  return (
    <form onSubmit={onSubmit} className="border border-border p-5 mb-6 space-y-3 bg-surface" data-testid="review-form">
      <p className="font-bold">How would you rate this course?</p>
      <StarInput value={rating} onChange={setRating} />
      <textarea aria-label="Your review" value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1000} placeholder="Tell others what you thought (optional)" className="input" />
      <button disabled={busy} className="btn-dark">{busy ? 'Submitting…' : 'Submit review'}</button>
    </form>
  );
}

function MyReview({ review, courseId, onChanged }: { review: any; courseId: string; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [rating, setRating] = useState<number>(review.rating);
  const [comment, setComment] = useState<string>(review.comment ?? '');
  const { save, remove, busy } = useManageReview();

  if (editing) {
    return (
      <form onSubmit={async (e) => { e.preventDefault(); if (await save(review.id, courseId, rating, comment)) { setEditing(false); onChanged(); } }} className="border border-border p-5 mb-6 space-y-3 bg-surface" data-testid="review-edit-form">
        <p className="font-bold">Edit your review</p>
        <StarInput value={rating} onChange={setRating} />
        <textarea aria-label="Your review" value={comment} onChange={(e) => setComment(e.target.value)} rows={3} maxLength={1000} className="input" />
        <div className="flex gap-2">
          <button disabled={busy} className="btn-dark">{busy ? 'Saving…' : 'Save changes'}</button>
          <button type="button" className="btn-outline" onClick={() => setEditing(false)}>Cancel</button>
        </div>
      </form>
    );
  }
  return (
    <div className="border border-border p-5 mb-6 bg-surface" data-testid="my-review">
      <p className="font-bold">Your review</p>
      <div className="flex items-center gap-2 mt-1"><Stars value={review.rating} /></div>
      {review.comment && <p className="text-sm mt-2 text-ink-soft whitespace-pre-line">{review.comment}</p>}
      <div className="flex gap-2 mt-3">
        <button className="btn-outline" onClick={() => { setRating(review.rating); setComment(review.comment ?? ''); setEditing(true); }}>Edit review</button>
        {confirming ? (
          <>
            <button className="btn-dark" disabled={busy} onClick={async () => { if (await remove(review.id, courseId)) onChanged(); }}>Confirm delete</button>
            <button className="btn-outline" onClick={() => setConfirming(false)}>Keep</button>
          </>
        ) : <button className="btn-outline" onClick={() => setConfirming(true)}>Delete review</button>}
      </div>
    </div>
  );
}
