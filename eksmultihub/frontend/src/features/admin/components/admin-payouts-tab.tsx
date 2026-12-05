'use client';
import { useState } from 'react';
import { getErrorMessage } from '@/infrastructure/api';
import { EmptyState, ErrorState, PageSpinner, useToast } from '@/shared/components/feedback';
import { Modal, StatusBadge } from '@/shared/components/ui';
import { fullName, moneyPlain, shortDate } from '@/shared/lib/format';
import { firstError } from '@/shared/lib/validators';
import { ProcessPayoutSchema } from '../schemas/process-payout.schema';
import type { PayoutDecision } from '../types/admin.types';
import { useGetAdminPayoutsQuery, useProcessPayoutMutation } from '../api/admin-api';

/** Creator payout requests: review and mark processed / failed. */
export function AdminPayoutsTab() {
  const toast = useToast();
  const { data: payouts = [], isLoading, error, refetch } = useGetAdminPayoutsQuery();
  const [processPayout] = useProcessPayoutMutation();
  const [payout, setPayout] = useState<any>(null);
  const [notes, setNotes] = useState('');

  async function act(fn: () => Promise<unknown>, ok: string) {
    try { await fn(); toast.success(ok); } catch (e) { toast.error(getErrorMessage(e)); }
  }
  async function decide(status: PayoutDecision, ok: string) {
    const problem = await firstError(ProcessPayoutSchema, { adminNotes: notes || undefined });
    if (problem) return toast.error(problem);
    const p = payout;
    setPayout(null);
    act(() => processPayout({ id: p.id, status, adminNotes: notes || undefined }).unwrap(), ok);
  }
  if (isLoading) return <PageSpinner />;
  if (error) return <ErrorState message={getErrorMessage(error)} onRetry={() => refetch()} />;

  return (
    <>
          payouts.length === 0 ? <EmptyState icon="card" title="No payout requests" /> : (
            <div className="border border-border overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface text-left"><tr>{['Creator', 'Amount', 'Requested', 'Status', ''].map((h) => <th key={h} className="px-4 py-3 font-bold">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-border">
                  {payouts.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3"><p className="font-bold">{fullName(p.creator)}</p><p className="text-xs text-ink-muted">{p.creator?.email}</p></td>
                      <td className="px-4 py-3 font-bold">{moneyPlain(p.amountCents)}</td>
                      <td className="px-4 py-3">{shortDate(p.requestedAt)}</td>
                      <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
                      <td className="px-4 py-3 text-right">{p.status === 'PENDING' && <button onClick={() => { setPayout(p); setNotes(''); }} className="btn-dark py-1.5">Process</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
      <Modal open={!!payout} onClose={() => setPayout(null)} title="Process payout">
        <p className="text-sm mb-3">{moneyPlain(payout?.amountCents)} to <b>{fullName(payout?.creator)}</b></p>
        <label htmlFor="pn" className="label">Notes (optional)</label>
        <textarea id="pn" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={500} className="input" />
        <div className="flex justify-end gap-3 mt-4">
          <button onClick={() => decide('FAILED', 'Payout marked failed')} className="btn-danger">Mark failed</button>
          <button onClick={() => decide('PROCESSED', 'Payout processed')} className="btn-primary">Mark paid</button>
        </div>
      </Modal>
    </>
  );
}
