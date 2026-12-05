'use client';
import { getErrorMessage } from '@/infrastructure/api';
import { PayoutsTable, usePayoutRequest } from '@/features/payouts';
import { ErrorState, PageSpinner } from '@/shared/components/feedback';
import { Button } from '@/shared/components/ui';
import { moneyPlain } from '@/shared/lib/format';

/** "Payouts" tab: request a payout and see the history of requests. */
export function PayoutsTab() {
  const { payouts, isLoading, error, refetch, request, requesting, hasPending, totals } = usePayoutRequest();
  if (isLoading) return <PageSpinner />;
  if (error) return <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />;

  return (
    <section>
      <div className="flex items-center justify-between mb-4 gap-3 flex-wrap">
        <div>
          <h2 className="h-section">Payouts</h2>
          {payouts.length > 0 && <p className="text-sm text-ink-muted mt-1">Paid out {moneyPlain(totals.paidCents)} • waiting {moneyPlain(totals.pendingCents)}</p>}
        </div>
        <Button variant="primary" onClick={request} disabled={requesting || hasPending} title={hasPending ? 'You already have a pending payout' : undefined}>Request payout</Button>
      </div>
      {payouts.length === 0 ? <p className="text-sm text-ink-muted">No payouts yet. You can request one once your courses have earned revenue.</p> : <PayoutsTable payouts={payouts} />}
    </section>
  );
}
