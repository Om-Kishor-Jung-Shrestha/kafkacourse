import { act, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { renderHookWithProviders, testUser } from '@/shared/test-utils/render';
import { useCouponActions } from '../hooks/use-coupon-actions';

const API = 'http://api.test';
const setup = () => renderHookWithProviders(() => useCouponActions(), { user: testUser({ role: 'CREATOR' }) });

describe('useCouponActions', () => {
  it('creates a valid coupon', async () => {
    let body: any;
    server.use(http.post(`${API}/api/coupons`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ id: 'k1' }, { status: 201 }); }));
    const { result } = setup();
    let ok = false;
    await act(async () => { ok = await result.current.create({ code: 'SAVE20', percentOff: 20 }); });
    expect(ok).toBe(true);
    expect(body).toMatchObject({ code: 'SAVE20', percentOff: 20 });
    expect(await screen.findByText('Coupon created')).toBeInTheDocument();
  });

  it('blocks an invalid coupon locally', async () => {
    const called = jest.fn();
    server.use(http.post(`${API}/api/coupons`, () => { called(); return HttpResponse.json({}); }));
    const { result } = setup();
    await act(async () => { await result.current.create({ code: 'x', percentOff: 500 }); });
    expect(await screen.findByText(/3–32 letters/)).toBeInTheDocument();
    expect(called).not.toHaveBeenCalled();
  });

  it('toggle flips isActive; remove deletes', async () => {
    let patch: any; let deleted = false;
    server.use(
      http.patch(`${API}/api/coupons/k1`, async ({ request }) => { patch = await request.json(); return HttpResponse.json({}); }),
      http.delete(`${API}/api/coupons/k1`, () => { deleted = true; return HttpResponse.json({}); }),
    );
    const { result } = setup();
    await act(async () => { await result.current.toggle({ id: 'k1', isActive: true }); await result.current.remove({ id: 'k1' }); });
    expect(patch).toEqual({ isActive: false });
    expect(deleted).toBe(true);
  });
});
