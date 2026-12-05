'use client';
import Link from 'next/link';
import { CourseCard } from './course-card';
import { CourseCardSkeleton } from './course-card-skeleton';
import { getErrorMessage } from '@/infrastructure/api';
import { useGetRecommendationsQuery } from '../api/course-api';
import { EmptyState, ErrorState } from '@/shared/components/feedback';
import { useRequireAuth } from '@/features/auth';
export function RecommendationsPage() {
  const { allowed } = useRequireAuth();
  const { data, isLoading, error: queryError } = useGetRecommendationsQuery(24, { skip: !allowed });
  const recs = isLoading || !allowed ? null : data ?? [];
  const error = queryError ? getErrorMessage(queryError) : '';

  return (
    <div className="container-x py-8">
      <h1 className="text-3xl font-bold tracking-tight">Recommendations</h1>
      <p className="text-ink-muted mt-1 mb-8">Picked for you by blending what&apos;s similar to your courses with what similar learners enroll in.</p>
      {error && <ErrorState message={error} />}
      {recs === null ? (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-8">{Array.from({ length: 8 }).map((_, i) => <CourseCardSkeleton key={i} />)}</div>
      ) : recs.length === 0 ? (
        <EmptyState icon="rocket" title="No recommendations yet" text="Enroll in a course or two and we'll start suggesting what to learn next." action={<Link href="/courses" className="btn-dark">Browse courses</Link>} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-8">{recs.map((c) => <CourseCard key={c.id} course={c} />)}</div>
      )}
    </div>
  );
}
