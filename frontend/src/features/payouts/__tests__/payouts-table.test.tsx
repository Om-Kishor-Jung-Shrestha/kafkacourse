import { render, screen, within } from '@testing-library/react';
import { PayoutsTable } from '../components/payouts-table';

describe('PayoutsTable', () => {
  it('lists requests with amount, status and notes', () => {
    render(<PayoutsTable payouts={[{ id: 'p1', status: 'PAID', amountCents: 5000, requestedAt: '2026-02-02T00:00:00Z', processedAt: '2026-02-05T00:00:00Z', adminNotes: 'Bank transfer' }, { id: 'p2', status: 'PENDING', amountCents: 1200, requestedAt: '2026-03-01T00:00:00Z' }]} />);
    const rows = within(screen.getByRole('table', { name: 'Payout requests' })).getAllByRole('row');
    expect(rows).toHaveLength(3);
    expect(rows[1]).toHaveTextContent('$50.00');
    expect(rows[1]).toHaveTextContent('Bank transfer');
    expect(rows[2]).toHaveTextContent('$12.00');
    expect(rows[2]).toHaveTextContent('—');
  });
});
