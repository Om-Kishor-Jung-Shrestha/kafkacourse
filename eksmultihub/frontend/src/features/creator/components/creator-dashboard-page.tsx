'use client';
import Link from 'next/link';
import { getErrorMessage } from '@/infrastructure/api';
import { useGetCreatorAnalyticsQuery } from '@/features/analytics';
import { useRequireAuth } from '@/features/auth';
import { EmptyState, ErrorState, PageSpinner } from '@/shared/components/feedback';
import { Icon, PageHeader, Tabs } from '@/shared/components/ui';
import { useCreatorTab, type CreatorTab } from '../hooks/use-creator-tab';
import { CreatorOverviewStats } from './creator-overview-stats';
import { GeneralCoursesTab } from './general-courses-tab';
import { PayoutsTab } from './payouts-tab';
import { SalesTab } from './sales-tab';

const TABS: { id: CreatorTab; label: string }[] = [
  { id: 'courses', label: 'General Courses' },
  { id: 'sales', label: 'Sales' },
  { id: 'payouts', label: 'Payouts' },
];

/** Creator Studio dashboard: headline stats + three tabs, each rendered by its own component in the same page. */
export function CreatorDashboardPage() {
  const { allowed, user } = useRequireAuth(['CREATOR', 'ADMIN']);
  const { tab, setTab } = useCreatorTab();
  const analytics = useGetCreatorAnalyticsQuery(undefined, { skip: !allowed });

  if (user && !allowed) {
    return <div className="container-x py-16"><EmptyState icon="shield" title="Creator access required" text="Become an instructor to create and manage courses." action={<Link href="/teach" className="btn-dark">Become an instructor</Link>} /></div>;
  }
  if (!allowed) return <PageSpinner />;

  return (
    <div className="container-x py-10">
      <PageHeader
        title="Creator Studio"
        subtitle="Manage your courses, track performance and request payouts."
        action={<div className="flex gap-2"><Link href="/creator/coupons" className="btn-outline"><Icon name="tag" size={16} /> Coupons</Link><Link href="/creator/courses/new" className="btn-primary"><Icon name="plus" size={16} /> New course</Link></div>}
      />
      {analytics.error && <ErrorState message={getErrorMessage(analytics.error)} onRetry={() => analytics.refetch()} />}
      {analytics.data && <CreatorOverviewStats analytics={analytics.data} />}

      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      <div className="mt-6" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === 'courses' && <GeneralCoursesTab />}
        {tab === 'sales' && <SalesTab />}
        {tab === 'payouts' && <PayoutsTab />}
      </div>
    </div>
  );
}
