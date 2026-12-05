'use client';
import { BarChart } from '@/shared/components/ui';
import { moneyPlain } from '@/shared/lib/format';
import type { CreatorAnalytics } from '../types/analytics.types';
import { toChartData } from '../utils/analytics.utils';

/** Revenue by month (last 6 months) as a bar chart. */
export function RevenueChart({ months }: { months: CreatorAnalytics['revenueByMonth'] }) {
  return (
    <section className="card p-6 lg:col-span-2">
      <h2 className="font-bold text-lg">Revenue — last 6 months</h2>
      <BarChart data={toChartData(months)} format={(v) => moneyPlain(v)} />
    </section>
  );
}
