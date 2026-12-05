'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ErrorState, PageSpinner } from '@/shared/components/feedback';
import { getErrorMessage } from '@/infrastructure/api';
import { useGetOrderQuery } from '../api/payment-api';
import { Icon } from '@/shared/components/ui';
import { fullName, moneyPlain, shortDate } from '@/shared/lib/format';
import { useRequireAuth } from '@/features/auth';
/**
 * Dedicated receipt page. The printable area (.print-area) is ONLY the receipt: company header, receipt/order
 * details, billing information, purchased items, totals and payment details. Navigation, buttons and the rest of
 * the page are hidden when printing / saving as PDF.
 */
export function ReceiptPage() {
  const { orderId } = useParams<{ orderId: string }>();
  const { user, allowed } = useRequireAuth();
  const { data: order, error: queryError } = useGetOrderQuery(orderId, { skip: !allowed });
  const error = queryError ? getErrorMessage(queryError) : '';


  if (error) return <div className="container-x py-12 max-w-2xl"><ErrorState message={error} /><Link href="/purchases" className="btn-dark mt-4">My orders</Link></div>;
  if (!allowed || !order) return <PageSpinner />;

  const number = `MH-${order.id.slice(-8).toUpperCase()}`;
  const method = !order.stripeSessionId ? 'Free order — no payment required' : order.stripeSessionId.startsWith('mock_sess_') ? 'Test payment (no card was charged)' : 'Credit / debit card (Stripe)';
  const date = order.paidAt ?? order.createdAt;

  return (
    <div className="container-x py-10 max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 no-print">
        <Link href="/purchases" className="text-primary font-bold hover:underline">← My orders</Link>
        <button onClick={() => window.print()} className="btn-dark"><Icon name="print" size={16} />Print / Save as PDF</button>
      </div>

      <article className="print-area bg-white border border-border p-8 sm:p-10" aria-label={`Receipt ${number}`}>
        <header className="flex flex-wrap items-start justify-between gap-6 pb-6 border-b-2 border-ink">
          <div>
            <div className="flex items-center gap-2"><span className="w-9 h-9 bg-primary text-white inline-flex items-center justify-center font-bold text-lg">M</span><span className="text-2xl font-bold tracking-tight">MultiHub</span></div>
            <p className="text-xs text-ink-muted mt-2">Online learning platform</p>
          </div>
          <div className="text-right">
            <h1 className="text-2xl font-bold uppercase tracking-wide">Receipt</h1>
            <p className="text-sm mt-1"><span className="text-ink-muted">No.</span> <b>{number}</b></p>
            <p className="text-sm"><span className="text-ink-muted">Date</span> <b>{shortDate(date)}</b></p>
          </div>
        </header>

        <section className="grid sm:grid-cols-2 gap-6 py-6 text-sm">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wide text-ink-muted mb-1.5">Billed to</h2>
            <p className="font-bold">{fullName(user)}</p>
            <p>{user?.email}</p>
          </div>
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wide text-ink-muted mb-1.5">Payment</h2>
            <p>{method}</p>
            <p className="text-ink-muted">Status: <b className="text-ink">{order.status === 'COMPLETED' ? 'Paid' : order.status === 'REFUNDED' ? 'Refunded' : 'Pending'}</b></p>
            <p className="text-ink-muted">Order ref: {order.id}</p>
          </div>
        </section>

        <table className="w-full text-sm">
          <thead><tr className="border-y border-border text-left bg-surface"><th className="py-2.5 px-2 font-bold">Course</th><th className="py-2.5 px-2 font-bold text-right">Price</th><th className="py-2.5 px-2 font-bold text-right">Discount</th><th className="py-2.5 px-2 font-bold text-right">Amount</th></tr></thead>
          <tbody>
            {order.items.map((it: any) => (
              <tr key={it.paymentId} className="border-b border-border align-top">
                <td className="py-3 px-2">{it.course?.title ?? 'Course'}{it.status === 'REFUNDED' && <span className="ml-2 text-xs font-bold text-error">REFUNDED</span>}</td>
                <td className="py-3 px-2 text-right">{moneyPlain(it.amountCents + it.discountCents)}</td>
                <td className="py-3 px-2 text-right">{it.discountCents > 0 ? `−${moneyPlain(it.discountCents)}` : '—'}</td>
                <td className="py-3 px-2 text-right font-bold">{moneyPlain(it.amountCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="mt-5 ml-auto w-full sm:w-72 text-sm space-y-1.5">
          <div className="flex justify-between"><dt>Subtotal</dt><dd>{moneyPlain(order.subtotalCents)}</dd></div>
          {order.discountCents > 0 && <div className="flex justify-between"><dt>Discount{order.couponCode ? ` (${order.couponCode})` : ''}</dt><dd>−{moneyPlain(order.discountCents)}</dd></div>}
          <div className="flex justify-between text-lg font-bold border-t-2 border-ink pt-2 mt-2"><dt>Total paid</dt><dd>{moneyPlain(order.totalCents)} <span className="text-xs font-normal text-ink-muted">USD</span></dd></div>
        </dl>

        <footer className="mt-10 pt-4 border-t border-border text-xs text-ink-muted">
          Thank you for learning with MultiHub. Refunds are available within 30 days of purchase while less than half of the course is completed. This receipt was generated electronically and is valid without a signature.
        </footer>
      </article>
    </div>
  );
}
