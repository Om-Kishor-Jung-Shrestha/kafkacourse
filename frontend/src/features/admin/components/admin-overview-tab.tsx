'use client';
import { BarChart, StatCard } from '@/shared/components/ui';
import { moneyPlain } from '@/shared/lib/format';

/** Platform headline numbers, revenue chart and the "needs attention" shortcuts. */
export function AdminOverviewTab({ analytics, pendingCourses, pendingPayouts, onGo }: { analytics: any; pendingCourses: number; pendingPayouts: number; onGo: (tab: 'courses' | 'payouts') => void }) {
  return (
          <>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
              <StatCard icon="users" label="Users" value={analytics.totalUsers} />
              <StatCard icon="award" label="Creators" value={analytics.totalCreators} />
              <StatCard icon="book" label="Enrollments" value={analytics.totalEnrollments} />
              <StatCard icon="dollar" label="Revenue" value={moneyPlain(analytics.totalRevenueCents)} />
            </div>
            <div className="grid lg:grid-cols-3 gap-6">
              <section className="card p-6 lg:col-span-2"><h2 className="font-bold text-lg">Platform revenue — last 6 months</h2><BarChart data={(analytics.revenueByMonth ?? []).map((m: any) => ({ label: m.month, value: m.revenueCents }))} format={moneyPlain} /></section>
              <section className="card p-6 space-y-3">
                <h2 className="font-bold text-lg">Needs attention</h2>
                <button onClick={() => onGo('courses')} className="w-full flex items-center justify-between border border-border p-3 hover:bg-surface"><span>Courses awaiting review</span><b>{pendingCourses}</b></button>
                <button onClick={() => onGo('payouts')} className="w-full flex items-center justify-between border border-border p-3 hover:bg-surface"><span>Pending payouts</span><b>{pendingPayouts}</b></button>
              </section>
            </div>
          </>
  );
}
