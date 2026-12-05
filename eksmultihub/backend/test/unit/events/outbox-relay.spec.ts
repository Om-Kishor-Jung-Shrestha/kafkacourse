process.env.DAPR_ENABLED = 'false';
process.env.OUTBOX_MAX_ATTEMPTS = '3';

import { OutboxRelayService, backoffMs } from '../../../src/common/outbox/outbox-relay.service';
import { InboxService } from '../../../src/common/inbox/inbox.service';
import { MetricsService } from '../../../src/metrics/metrics.service';
import { EVENT_CATALOG } from '../../../src/shared/events';
import { createFakePrisma, stubLogger } from '../../helpers/fake-prisma';

function setup(publish: (transport: string, envelope: any) => Promise<void> = async () => undefined) {
  const prisma = createFakePrisma();
  const metrics = new MetricsService();
  const bus: any = { publish: jest.fn(publish) };
  const relay = new OutboxRelayService(prisma, bus, new InboxService(prisma, metrics), stubLogger, metrics);
  const add = (topic: string, payload: any, extra: any = {}) =>
    prisma.outboxEvent.create({ data: { aggregateType: 'Payment', aggregateId: 'agg-1', eventType: 'X', payload, timestamp: new Date(), topic, component: 'durable', ...extra } });
  return { prisma, bus, relay, add };
}
const PAYMENT = { paymentId: 'p', userId: 'u', courseId: 'c', amountCents: 500 };

describe('OutboxRelayService', () => {
  it('publishes a pending row once, with a complete envelope, and marks it published', async () => {
    const { prisma, bus, relay, add } = setup();
    await add('payment.completed', PAYMENT);
    await relay.relay();
    expect(bus.publish).toHaveBeenCalledTimes(1);
    const [transport, env] = bus.publish.mock.calls[0];
    expect(transport).toBe('kafka');
    expect(env).toMatchObject({ type: 'payment.completed', version: 1, topic: 'payment.completed', aggregate: { type: 'Payment', id: 'agg-1' }, payload: PAYMENT });
    expect(env.id).toBeTruthy();
    expect(env.correlationId).toBe(env.id); // flow root when nothing was propagated
    expect(prisma.db.outboxEvent[0]).toMatchObject({ published: true, deliveredTransports: ['kafka'] });
    await relay.relay();
    expect(bus.publish).toHaveBeenCalledTimes(1); // never republished
  });

  it('routes by the catalog, not by the legacy component hint (Redis for immediate events)', async () => {
    const { bus, relay, add } = setup();
    await add('user.login', { userId: 'u', ip: '1.1.1.1' }, { component: 'durable' /* wrong hint on purpose */ });
    await relay.relay();
    expect(bus.publish.mock.calls[0][0]).toBe('redis');
  });

  it('keeps the row pending, records the error and backs off when publishing fails (event is NOT lost, NOT delivered locally)', async () => {
    const { prisma, relay, add } = setup(async () => { throw new Error('dapr sidecar unreachable'); });
    await add('payment.completed', PAYMENT);
    await relay.relay();
    expect(prisma.db.outboxEvent[0]).toMatchObject({ published: false, retryCount: 1, lastError: 'dapr sidecar unreachable' });
    expect(prisma.db.outboxEvent[0].nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
    const before = prisma.db.outboxEvent[0].retryCount;
    await relay.relay(); // not due yet (backoff) → untouched
    expect(prisma.db.outboxEvent[0].retryCount).toBe(before);
  });

  it('recovers: a later attempt after the outage publishes the same row', async () => {
    let up = false;
    const { prisma, bus, relay, add } = setup(async () => { if (!up) throw new Error('down'); });
    await add('payment.completed', PAYMENT);
    await relay.relay();
    up = true;
    prisma.db.outboxEvent[0].nextAttemptAt = new Date(Date.now() - 1);
    prisma.db.outboxEvent[0].lockedUntil = null;
    await relay.relay();
    expect(prisma.db.outboxEvent[0]).toMatchObject({ published: true, lastError: null });
    expect(bus.publish).toHaveBeenCalledTimes(2);
  });

  it('dead-letters after OUTBOX_MAX_ATTEMPTS instead of retrying forever', async () => {
    const { prisma, relay, add } = setup(async () => { throw new Error('permanent'); });
    await add('payment.completed', PAYMENT);
    for (let i = 0; i < 3; i++) {
      const row = prisma.db.outboxEvent[0];
      row.nextAttemptAt = null; row.lockedUntil = null;
      await relay.relay();
    }
    expect(prisma.db.outboxEvent[0].deadLetteredAt).toBeInstanceOf(Date);
    expect(prisma.db.deadLetterEvent).toHaveLength(1);
    expect(prisma.db.deadLetterEvent[0]).toMatchObject({ source: 'outbox', topic: 'payment.completed' });
    await relay.relay();
    expect(prisma.db.outboxEvent[0].retryCount).toBe(3); // dead-lettered rows are not claimed again
  });

  it('dead-letters a contract-violating payload immediately (it can never succeed)', async () => {
    const { prisma, bus, relay, add } = setup();
    await add('payment.completed', { paymentId: 'p' });
    await relay.relay();
    expect(bus.publish).not.toHaveBeenCalled();
    expect(prisma.db.outboxEvent[0].deadLetteredAt).toBeInstanceOf(Date);
    expect(prisma.db.deadLetterEvent[0].error).toMatch(/contract violation/);
  });

  it('dual-transport event: a failure on one transport never re-publishes the transport that already succeeded', async () => {
    // Temporarily declare a dual-publication event to exercise per-transport tracking.
    EVENT_CATALOG.push({ name: 'test.dual', version: 1, owner: 't', publisher: 't', transports: ['kafka', 'redis'], consumers: [], durability: 'durable-replayable', ordering: 'none', recovery: '', schema: { x: 's' } });
    try {
      let redisUp = false;
      const { prisma, bus, relay, add } = setup(async (t) => { if (t === 'redis' && !redisUp) throw new Error('redis down'); });
      await add('test.dual', { x: 'y' });
      await relay.relay();
      expect(prisma.db.outboxEvent[0]).toMatchObject({ published: false, deliveredTransports: ['kafka'] });
      redisUp = true;
      prisma.db.outboxEvent[0].nextAttemptAt = null; prisma.db.outboxEvent[0].lockedUntil = null;
      await relay.relay();
      const calls = bus.publish.mock.calls.map((c: any[]) => c[0]);
      expect(calls.filter((t: string) => t === 'kafka')).toHaveLength(1); // kafka published exactly once
      expect(calls.filter((t: string) => t === 'redis')).toHaveLength(2); // failed, then succeeded
      expect(prisma.db.outboxEvent[0]).toMatchObject({ published: true, deliveredTransports: ['kafka', 'redis'] });
      expect(bus.publish.mock.calls[0][1].id).toBe(bus.publish.mock.calls[2][1].id); // same event id on both transports → consumers dedupe
    } finally {
      EVENT_CATALOG.pop();
    }
  });

  it('overlapping ticks never publish the same row twice (re-entrancy guard + lease)', async () => {
    const { bus, relay, add } = setup(async () => { await new Promise((r) => setTimeout(r, 30)); });
    await add('payment.completed', PAYMENT);
    await Promise.all([relay.tick(), relay.tick(), relay.tick()]);
    expect(bus.publish).toHaveBeenCalledTimes(1);
  });

  it('two relay instances (leases) share the table without double-publishing', async () => {
    const a = setup(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const bus2: any = { publish: jest.fn(async () => { await new Promise((r) => setTimeout(r, 20)); }) };
    const relay2 = new OutboxRelayService(a.prisma, bus2, new InboxService(a.prisma, new MetricsService()), stubLogger, new MetricsService());
    for (let i = 0; i < 6; i++) await a.add('payment.completed', { ...PAYMENT, paymentId: `p${i}` });
    await Promise.all([a.relay.relay(), relay2.relay()]);
    const total = a.bus.publish.mock.calls.length + bus2.publish.mock.calls.length;
    expect(total).toBe(6);
  });

  it('backoff grows exponentially with a cap', () => {
    expect(backoffMs(1)).toBeLessThan(1300);
    expect(backoffMs(4)).toBeGreaterThan(5000);
    expect(backoffMs(30)).toBeLessThanOrEqual(5 * 60_000 * 1.21);
  });
});
