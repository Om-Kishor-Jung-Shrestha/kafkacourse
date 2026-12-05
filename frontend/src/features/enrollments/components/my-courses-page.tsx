'use client';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { useMyEnrollments } from '../hooks/use-my-enrollments';
import { EnrollmentCard } from './enrollment-card';
import { enrollmentStats, filterEnrollments, type EnrollmentTab } from '../utils/enrollment.utils';
import { EmptyState, ErrorState, PageSpinner } from '@/shared/components/feedback';
import { Tabs } from '@/shared/components/ui';
import { Icon } from '@/shared/components/ui';
import { useRequireAuth } from '@/features/auth';

export function MyCoursesPage() {
  const { user, allowed } = useRequireAuth();
  const mine = useMyEnrollments();
  const enrollments = !allowed || mine.isLoading ? null : mine.enrollments;
  const error = mine.error ? getErrorMessage(mine.error) : '';
  const [tab, setTab] = useState<EnrollmentTab>('all');
  const [q, setQ] = useState('');

  const stats = useMemo(() => enrollmentStats(enrollments), [enrollments]);
  const visible = useMemo(() => filterEnrollments(enrollments, tab, q), [enrollments, tab, q]);

  if (!allowed || (enrollments === null && !error)) return <PageSpinner />;

  return (
    <>
      <div className="container-x py-8">
        <h1 className="text-3xl font-bold tracking-tight">My Courses</h1>
        <p className="text-ink-muted mt-1 mb-6">Everything you&apos;ve enrolled in.</p>
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'all', label: 'All courses', count: stats.total }, { id: 'progress', label: 'In progress', count: stats.inProgress }, { id: 'completed', label: 'Completed', count: stats.completed }]} />
        <div className="pt-6" />
        {error && <ErrorState message={error} />}

        {user && !user.isEmailVerified && (
          <div className="border border-amber-200 bg-amber-50 text-amber-900 text-sm p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
            <span className="flex items-center gap-2"><Icon name="mail" size={18} /> Your email isn&apos;t verified yet. Verify it to unlock teaching.</span>
            <Link href="/profile" className="font-bold underline">Verify email</Link>
          </div>
        )}

        {enrollments && enrollments.length > 0 && (
          <div className="flex items-center border border-ink/70 h-11 px-3 max-w-sm mb-6 focus-within:ring-2 focus-within:ring-primary/40">
            <Icon name="search" size={16} className="text-ink-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search my courses" aria-label="Search my courses" className="flex-1 outline-none px-2 text-sm bg-transparent" />
          </div>
        )}

        {enrollments && enrollments.length === 0 ? (
          <EmptyState icon="book" title="You haven't enrolled in any courses yet" text="Explore the catalog and start learning today." action={<Link href="/courses" className="btn-dark">Browse courses</Link>} />
        ) : visible.length === 0 ? (
          <EmptyState icon="search" title="Nothing here" text={q ? 'No courses match your search.' : tab === 'completed' ? 'Finish a course to see it here.' : 'Everything is completed — nice work!'} />
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
            {visible.map((e) => <EnrollmentCard key={e.id} enrollment={e} />)}
          </div>
        )}

      </div>
    </>
  );
}
