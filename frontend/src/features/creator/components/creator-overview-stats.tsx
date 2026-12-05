'use client';
import { StatCard } from '@/shared/components/ui';
import { moneyPlain } from '@/shared/lib/format';
import { CreatorAnalytics } from '@/features/analytics';
/** The six headline numbers shown above the tabs. */
export function CreatorOverviewStats({ analytics: a }: { analytics: CreatorAnalytics }) {
  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
      <StatCard icon="layers" label="Courses" value={a.totalCourses} hint={`${a.publishedCourses} published`} />
      <StatCard icon="users" label="Enrollments" value={a.totalEnrollments} />
      <StatCard icon="dollar" label="Gross sales" value={moneyPlain(a.totalRevenueCents)} />
      <StatCard icon="card" label="Your earnings" value={moneyPlain(a.earningsCents ?? 0)} hint={`after ${a.commissionPercent}% platform fee`} />
      <StatCard icon="heart" label="Avg rating" value={a.averageRating ? a.averageRating.toFixed(1) : '—'} hint={`${a.reviewCount} reviews`} />
      <StatCard icon="clock" label="Pending payout" value={moneyPlain(a.pendingPayoutCents)} />
    </div>
  );
}
