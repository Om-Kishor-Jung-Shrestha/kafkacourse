'use client';
import { StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/shared/components/ui';
import { moneyPlain, shortDate } from '@/shared/lib/format';
import type { Payout } from '../types/payout.types';

/** The creator's payout requests, newest first as returned by the API. */
export function PayoutsTable({ payouts }: { payouts: Payout[] }) {
  return (
    <Table aria-label="Payout requests">
      <TableHeader>
        <TableRow>{['Requested', 'Amount', 'Status', 'Processed', 'Notes'].map((h) => <TableHead key={h} scope="col">{h}</TableHead>)}</TableRow>
      </TableHeader>
      <TableBody>
        {payouts.map((p) => (
          <TableRow key={p.id}>
            <TableCell>{shortDate(p.requestedAt)}</TableCell>
            <TableCell className="font-bold">{moneyPlain(p.amountCents)}</TableCell>
            <TableCell><StatusBadge status={p.status} /></TableCell>
            <TableCell>{shortDate(p.processedAt)}</TableCell>
            <TableCell className="text-ink-muted">{p.adminNotes ?? '—'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
