import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderHookWithProviders, testUser } from '@/shared/test-utils/render';
import { usePayoutRequest } from '../hooks/use-payout-request';

const API = 'http://api.test';

describe('usePayoutRequest', () => {
  it('exposes the payouts, totals and a pending flag', async () => {
    server.use(http.get(`${API}/api/payouts/me`, () => HttpResponse.json([{ id: 'a', status: 'PAID', amountCents: 700, requestedAt: '2026-01-01' }, { id: 'b', status: 'PENDING', amountCents: 300, requestedAt: '2026-01-02' }])));
    const { result } = renderHookWithProviders(() => usePayoutRequest(), { user: testUser({ role: 'CREATOR' }) });
    await waitFor(() => expect(result.current.payouts).toHaveLength(2));
    expect(result.current.hasPending).toBe(true);
    expect(result.current.totals).toEqual({ paidCents: 700, pendingCents: 300, count: 2 });
  });

  it('request() posts and toasts', async () => {
    let posted = false;
    server.use(
      http.get(`${API}/api/payouts/me`, () => HttpResponse.json([])),
      http.post(`${API}/api/payouts/request`, () => { posted = true; return HttpResponse.json({}, { status: 201 }); }),
    );
    const { result } = renderHookWithProviders(() => usePayoutRequest(), { user: testUser({ role: 'CREATOR' }) });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await act(async () => { await result.current.request(); });
    expect(posted).toBe(true);
    expect(await screen.findByText('Payout requested')).toBeInTheDocument();
  });
});
