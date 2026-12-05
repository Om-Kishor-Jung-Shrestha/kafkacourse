'use client';
import Link from 'next/link';
import { useMemo } from 'react';
import { CourseRow, useGetRecommendationsQuery } from '@/features/courses';

import { getErrorMessage } from '@/infrastructure/api';
import { useMyEnrollments } from '../hooks/use-my-enrollments';
import { EnrollmentCard } from './enrollment-card';
import { EmptyState, ErrorState, PageSpinner } from '@/shared/components/feedback';
import { StatCard } from '@/shared/components/ui';
import { Icon } from '@/shared/components/ui';
import { duration } from '@/shared/lib/format';
import { useRequireAuth } from '@/features/auth';
/** Learner overview: stats, resume, in-progress courses, recommendations. */
export function LearnerDashboardPage() {
  const { user, allowed } = useRequireAuth();
  const mine = useMyEnrollments();
  const enrollments = !allowed || mine.isLoading ? null : mine.enrollments;
  const error = mine.error ? getErrorMessage(mine.error) : '';
  const recsQ = useGetRecommendationsQuery(8, { skip: !allowed });
  const recs = recsQ.isLoading ? null : recsQ.data ?? [];

  const stats = useMemo(() => {
    const list = enrollments ?? [];
    const completed = list.filter((e) => e.status === 'COMPLETED').length;
    return { total: list.length, completed, inProgress: list.length - completed, lessons: list.reduce((a, e) => a + (e.completedCount ?? 0), 0) };
  }, [enrollments]);

  const inProgress = useMemo(() => (enrollments ?? []).filter((e) => e.status !== 'COMPLETED').sort((a, b) => (b.progress > 0 ? 1 : 0) - (a.progress > 0 ? 1 : 0)), [enrollments]);
  const resume = inProgress[0];

  if (!allowed || (enrollments === null && !error)) return <PageSpinner />;

  return (
    <div className="container-x py-8">
      <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
      <p className="text-ink-muted mt-1 mb-8">Welcome back, {user?.firstName ?? 'learner'}. Here&apos;s where you left off.</p>
      {error && <ErrorState message={error} />}

      {user && !user.isEmailVerified && (
        <div className="border border-amber-200 bg-amber-50 text-amber-900 text-sm p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-2"><Icon name="mail" size={18} /> Your email isn&apos;t verified yet. Verify it to unlock teaching.</span>
          <Link href="/profile" className="font-bold underline">Verify email</Link>
        </div>
      )}

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-8">
        <StatCard icon="book" label="Enrolled" value={stats.total} />
        <StatCard icon="play" label="In progress" value={stats.inProgress} />
        <StatCard icon="award" label="Completed" value={stats.completed} />
        <StatCard icon="checkCircle" label="Lessons finished" value={stats.lessons} />
      </div>

      {resume && (
        <Link href={`/learn/${resume.id}`} className="card hover:shadow-card transition-shadow p-5 mb-8 flex flex-wrap items-center gap-4 justify-between">
          <div>
            <p className="text-xs font-bold uppercase tracking-wide text-primary">{resume.progress > 0 ? 'Continue where you left off' : 'Start your first lesson'}</p>
            <p className="font-bold text-lg mt-1">{resume.course?.title}</p>
            <p className="text-sm text-ink-muted">{Math.round(resume.progress * 100)}% complete{resume.totalSeconds > 0 && ` • ${duration(resume.totalSeconds)} total`}</p>
          </div>
          <span className="btn-primary"><Icon name="play" size={16} /> {resume.progress > 0 ? 'Resume' : 'Start'}</span>
        </Link>
      )}

      {enrollments && enrollments.length === 0 ? (
        <EmptyState icon="book" title="You haven't enrolled in any courses yet" text="Explore the catalog and start learning today." action={<Link href="/courses" className="btn-dark">Browse courses</Link>} />
      ) : (
        inProgress.length > 0 && (
          <section>
            <div className="flex items-end justify-between mb-4"><h2 className="h-section">Continue learning</h2><Link href="/my-courses" className="text-primary font-bold text-sm hover:underline">View all</Link></div>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-6">{inProgress.slice(0, 3).map((e) => <EnrollmentCard key={e.id} enrollment={e} />)}</div>
          </section>
        )
      )}

      <div className="mt-6"><CourseRow title="Recommended for you" courses={recs} loading={recs === null} /></div>
    </div>
  );
}
