import { BadGatewayException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { CheckoutHandler } from '../../../src/modules/payment/commands/checkout.handler';

/**
 * Confirm-on-return: the success page asks the server to verify an order with Stripe, so real payments complete even when no
 * webhook can reach the server. The "paid" decision must come from Stripe, and only the order's owner may trigger it.
 */
describe('CheckoutHandler.confirmOrder', () => {
  const order = (over: Record<string, unknown> = {}) => ({ id: 'o1', userId: 'u1', status: 'PENDING', stripeSessionId: 'cs_test_1', ...over });

  function build(orderRow: unknown, retrieve?: jest.Mock) {
    const prisma = { order: { findUnique: jest.fn().mockResolvedValue(orderRow) } };
    const logger = { log: jest.fn(), warn: jest.fn() };
    const handler = new CheckoutHandler(prisma as any, logger as any, {} as any);
    // env.stripeConfigured is false under test (no key), so inject a fake Stripe client.
    if (retrieve) (handler as any).stripe = { checkout: { sessions: { retrieve } } };
    const finalize = jest.spyOn(handler as any, 'finalizeOrder').mockResolvedValue({ completed: true });
    return { handler, finalize };
  }

  it('finalizes the order when Stripe says the session is paid', async () => {
    const retrieve = jest.fn().mockResolvedValue({ payment_status: 'paid' });
    const { handler, finalize } = build(order(), retrieve);
    await expect(handler.confirmOrder('u1', 'o1')).resolves.toEqual({ status: 'COMPLETED', confirmed: true });
    expect(retrieve).toHaveBeenCalledWith('cs_test_1');
    expect(finalize).toHaveBeenCalledWith('o1');
  });

  it('does nothing while Stripe says the session is unpaid', async () => {
    const { handler, finalize } = build(order(), jest.fn().mockResolvedValue({ payment_status: 'unpaid' }));
    await expect(handler.confirmOrder('u1', 'o1')).resolves.toEqual({ status: 'PENDING', confirmed: false });
    expect(finalize).not.toHaveBeenCalled();
  });

  it('is a no-op for an order that is already completed (no Stripe call)', async () => {
    const retrieve = jest.fn();
    const { handler, finalize } = build(order({ status: 'COMPLETED' }), retrieve);
    await expect(handler.confirmOrder('u1', 'o1')).resolves.toEqual({ status: 'COMPLETED', confirmed: true });
    expect(retrieve).not.toHaveBeenCalled();
    expect(finalize).not.toHaveBeenCalled();
  });

  it('never trusts the browser: mock sessions / no Stripe client are not confirmed', async () => {
    const mock = build(order({ stripeSessionId: 'mock_sess_1' }), jest.fn());
    await expect(mock.handler.confirmOrder('u1', 'o1')).resolves.toEqual({ status: 'PENDING', confirmed: false });
    const noStripe = build(order());
    await expect(noStripe.handler.confirmOrder('u1', 'o1')).resolves.toEqual({ status: 'PENDING', confirmed: false });
    expect(mock.finalize).not.toHaveBeenCalled();
    expect(noStripe.finalize).not.toHaveBeenCalled();
  });

  it("only the order's owner can confirm it", async () => {
    const { handler, finalize } = build(order({ userId: 'someone-else' }), jest.fn());
    await expect(handler.confirmOrder('u1', 'o1')).rejects.toBeInstanceOf(ForbiddenException);
    expect(finalize).not.toHaveBeenCalled();
  });

  it('404s for an unknown order', async () => {
    const { handler } = build(null, jest.fn());
    await expect(handler.confirmOrder('u1', 'nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('turns a Stripe outage into a clear 502 and leaves the order untouched', async () => {
    const { handler, finalize } = build(order(), jest.fn().mockRejectedValue(new Error('network down')));
    await expect(handler.confirmOrder('u1', 'o1')).rejects.toBeInstanceOf(BadGatewayException);
    expect(finalize).not.toHaveBeenCalled();
  });
});
