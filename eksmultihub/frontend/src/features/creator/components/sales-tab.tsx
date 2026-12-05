'use client';
import { getErrorMessage } from '@/infrastructure/api';
import { RevenueChart, TopCoursesList, shareColumnLabel, useCreatorSales } from '@/features/analytics';
import { ErrorState, PageSpinner } from '@/shared/components/feedback';
import { StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui';
import { moneyPlain, shortDate } from '@/shared/lib/format';

/** "Sales" tab: revenue by month, top courses and the recent-sales table. */
export function SalesTab() {
  const { analytics: a, sales: s, isLoading, error, refetch } = useCreatorSales();
  if (isLoading) return <PageSpinner />;
  if (error) return <ErrorState message={getErrorMessage(error)} onRetry={refetch} />;

  return (
    <div className="space-y-10">
      {a && (
        <div className="grid lg:grid-cols-3 gap-6">
          <RevenueChart months={a.revenueByMonth} />
          <TopCoursesList courses={a.topCourses} />
        </div>
      )}

      <section>
        <h2 className="h-section mb-4">Recent sales</h2>
        {!s || s.sales.length === 0 ? <p className="text-sm text-ink-muted">No sales yet — share a coupon link to get your first one.</p> : (
          <Table aria-label="Recent sales">
            <TableHeader>
              <TableRow>{['Date', 'Course', 'Buyer', 'Price paid', shareColumnLabel(s.commissionPercent), 'Status'].map((h) => <TableHead key={h} scope="col">{h}</TableHead>)}</TableRow>
            </TableHeader>
            <TableBody>
              {s.sales.map((x) => (
                <TableRow key={x.id}>
                  <TableCell className="whitespace-nowrap">{shortDate(x.paidAt)}</TableCell>
                  <TableCell>{x.courseTitle}{x.couponCode && <span className="ml-2 text-xs text-ink-muted">({x.couponCode})</span>}</TableCell>
                  <TableCell>{x.buyer}</TableCell>
                  <TableCell>{moneyPlain(x.amountCents)}</TableCell>
                  <TableCell className="font-bold">{x.status === 'REFUNDED' ? '—' : moneyPlain(x.creatorShareCents)}</TableCell>
                  <TableCell><StatusBadge status={x.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
