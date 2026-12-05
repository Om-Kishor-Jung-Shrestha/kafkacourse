import { http, HttpResponse } from 'msw';
import { server } from '@/mocks/server';
import { makeStore } from '@/store';

const API = 'http://api.test';
import { paymentApi } from '../api/payment-api';

describe('payment api', () => {
  it('getQuote posts the basket (and omits an empty coupon)', async () => {
    let body: any;
    server.use(http.post(`${API}/api/payments/quote`, async ({ request }) => { body = await request.json(); return HttpResponse.json({ lines: [], subtotalCents: 0, discountCents: 0, totalCents: 0, coupon: null }); }));
    await makeStore().dispatch(paymentApi.endpoints.getQuote.initiate({ courseIds: ['a', 'b'], couponCode: '' }));
    expect(body).toEqual({ courseIds: ['a', 'b'] });
  });
  it('checkout returns the stripe URL or a mock session', async () => {
    server.use(http.post(`${API}/api/payments/checkout`, () => HttpResponse.json({ mode: 'mock', sessionId: 's1', orderId: 'o1' }, { status: 201 })));
    const res: any = await makeStore().dispatch(paymentApi.endpoints.checkout.initiate({ courseIds: ['a'] }));
    expect(res.data).toEqual({ mode: 'mock', sessionId: 's1', orderId: 'o1' });
  });
  it('a quote for an invalid coupon surfaces the server message', async () => {
    server.use(http.post(`${API}/api/payments/quote`, () => HttpResponse.json({ message: 'Coupon expired' }, { status: 400 })));
    const res: any = await makeStore().dispatch(paymentApi.endpoints.getQuote.initiate({ courseIds: ['a'], couponCode: 'OLD' }));
    expect(res.error.data.message).toBe('Coupon expired');
  });
  it('confirmOrder asks the server to verify the order with Stripe (works without a webhook)', async () => {
    let hit = '';
    server.use(http.post(`${API}/api/payments/orders/o1/confirm`, ({ request }) => { hit = new URL(request.url).pathname; return HttpResponse.json({ status: 'PENDING', confirmed: false }); }));
    const res: any = await makeStore().dispatch(paymentApi.endpoints.confirmOrder.initiate('o1'));
    expect(hit).toBe('/api/payments/orders/o1/confirm');
    expect(res.data).toEqual({ status: 'PENDING', confirmed: false });
  });
  it('refundPayment posts to the refund endpoint', async () => {
    let hit = '';
    server.use(http.post(`${API}/api/payments/p1/refund`, ({ request }) => { hit = new URL(request.url).pathname; return HttpResponse.json({}); }));
    await makeStore().dispatch(paymentApi.endpoints.refundPayment.initiate('p1'));
    expect(hit).toBe('/api/payments/p1/refund');
  });
});
