'use client';
import Link from 'next/link';
import { getErrorMessage } from '@/infrastructure/api';
import { useGetAdminAnalyticsQuery } from '@/features/analytics';
import { useRequireAuth } from '@/features/auth';
import { useGetPendingCoursesQuery } from '@/features/courses';
import { EmptyState, ErrorState, PageSpinner } from '@/shared/components/feedback';
import { Icon, PageHeader, Tabs } from '@/shared/components/ui';
import { useGetAdminPayoutsQuery, useGetAdminUsersQuery } from '../api/admin-api';
import { useAdminTab, type AdminTab } from '../hooks/use-admin-tab';
import { AdminCoursesTab } from './admin-courses-tab';
import { AdminOverviewTab } from './admin-overview-tab';
import { AdminPayoutsTab } from './admin-payouts-tab';
import { AdminUsersTab } from './admin-users-tab';
import { StorageSettings } from './storage-settings';

/** Admin console: tabs for overview, course management (approvals + all courses), users, payouts and storage. */
export function AdminPage() {
  const { allowed, user } = useRequireAuth(['ADMIN']);
  const { tab, setTab } = useAdminTab();
  const analytics = useGetAdminAnalyticsQuery(undefined, { skip: !allowed });
  const pending = useGetPendingCoursesQuery(undefined, { skip: !allowed });
  const users = useGetAdminUsersQuery(undefined, { skip: !allowed });
  const payouts = useGetAdminPayoutsQuery(undefined, { skip: !allowed });

  if (user && !allowed) return <div className="container-x py-16"><EmptyState icon="shield" title="Admins only" text="You don't have access to this page." /></div>;
  if (!allowed || analytics.isLoading) return <PageSpinner />;

  const pendingPayouts = (payouts.data ?? []).filter((p) => p.status === 'PENDING').length;
  const pendingCourses = (pending.data ?? []).length;
  const error = analytics.error ? getErrorMessage(analytics.error) : '';

  return (
    <div className="container-x py-10">
      <PageHeader title="Admin" subtitle="Moderate courses, manage users and process payouts." action={<Link href="/creator/coupons" className="btn-outline"><Icon name="tag" size={16} />Platform coupons</Link>} />
      {error && <div className="mb-6"><ErrorState message={error} onRetry={() => analytics.refetch()} /></div>}

      <Tabs<AdminTab> value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: 'Overview' },
        { id: 'courses', label: 'Course approvals', count: pendingCourses },
        { id: 'users', label: 'Users', count: (users.data ?? []).length },
        { id: 'payouts', label: 'Payouts', count: pendingPayouts },
        { id: 'storage', label: 'Storage' },
      ]} />

      <div className="pt-8">
        {tab === 'overview' && analytics.data && <AdminOverviewTab analytics={analytics.data} pendingCourses={pendingCourses} pendingPayouts={pendingPayouts} onGo={setTab} />}
        {tab === 'courses' && <AdminCoursesTab />}
        {tab === 'users' && <AdminUsersTab />}
        {tab === 'payouts' && <AdminPayoutsTab />}
        {tab === 'storage' && <StorageSettings />}
      </div>
    </div>
  );
}
