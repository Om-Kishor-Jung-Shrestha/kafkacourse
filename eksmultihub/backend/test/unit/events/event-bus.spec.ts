// DAPR disabled → in-process delivery, exactly the code path (inbox + per-consumer isolation) the Dapr callback uses.
process.env.DAPR_ENABLED = 'false';

import { ConsumerFailedError, EventBusService } from '../../../src/common/events/event-bus.service';
import { InboxService } from '../../../src/common/inbox/inbox.service';
import { MetricsService } from '../../../src/metrics/metrics.service';
import { EventEnvelope } from '../../../src/shared/events';
import { createFakePrisma, stubLogger } from '../../helpers/fake-prisma';

const envelope = (over: Partial<EventEnvelope> = {}): EventEnvelope => ({
  id: 'evt-1', type: 'course.updated', version: 1, topic: 'course.updated', occurredAt: new Date().toISOString(),
  correlationId: 'corr-1', causationId: null, producer: 'course', aggregate: { type: 'Course', id: 'c1' }, payload: { courseId: 'c1' }, ...over,
});

function setup() {
  const prisma = createFakePrisma();
  const metrics = new MetricsService();
  const bus = new EventBusService(stubLogger, metrics, new InboxService(prisma, metrics), prisma);
  return { prisma, bus };
}

describe('EventBusService', () => {
  it('delivers to every consumer of the topic', async () => {
    const { bus } = setup();
    const a = jest.fn(), b = jest.fn();
    bus.subscribe('course.updated', a, { consumer: 'a' });
    bus.subscribe('course.updated', b, { consumer: 'b' });
    expect(await bus.deliver('course.updated', envelope())).toBe('processed');
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('a duplicate delivery runs no consumer again (at-least-once transport, effectively-once processing)', async () => {
    const { bus } = setup();
    const a = jest.fn();
    bus.subscribe('course.updated', a, { consumer: 'a' });
    await bus.deliver('course.updated', envelope());
    expect(await bus.deliver('course.updated', envelope())).toBe('duplicate');
    expect(a).toHaveBeenCalledTimes(1);
  });

  it('a failing consumer makes deliver() THROW (so the transport retries instead of acking) while healthy ones still run', async () => {
    const { bus } = setup();
    const good = jest.fn();
    bus.subscribe('course.updated', () => { throw new Error('boom'); }, { consumer: 'bad' });
    bus.subscribe('course.updated', good, { consumer: 'good' });
    await expect(bus.deliver('course.updated', envelope())).rejects.toBeInstanceOf(ConsumerFailedError);
    expect(good).toHaveBeenCalledTimes(1);
  });

  it('on redelivery ONLY the consumer that failed runs again — no duplicated side effects for the ones that succeeded', async () => {
    const { bus } = setup();
    const good = jest.fn();
    const flaky = jest.fn().mockRejectedValueOnce(new Error('transient')).mockResolvedValue(undefined);
    bus.subscribe('course.updated', good, { consumer: 'good' });
    bus.subscribe('course.updated', flaky, { consumer: 'flaky' });
    await expect(bus.deliver('course.updated', envelope())).rejects.toThrow();
    expect(await bus.deliver('course.updated', envelope())).toBe('processed');
    expect(good).toHaveBeenCalledTimes(1);
    expect(flaky).toHaveBeenCalledTimes(2);
  });

  it('the same event arriving through two transports (dual publication) is processed once per consumer', async () => {
    const { bus } = setup();
    const a = jest.fn();
    bus.subscribe('course.updated', a, { consumer: 'a' });
    await bus.deliver('course.updated', envelope(), 'kafka');
    await bus.deliver('course.updated', envelope(), 'redis');
    expect(a).toHaveBeenCalledTimes(1);
  });

  it('rejects two consumers with the same name on one topic', () => {
    const { bus } = setup();
    bus.subscribe('course.updated', jest.fn(), { consumer: 'a' });
    expect(() => bus.subscribe('course.updated', jest.fn(), { consumer: 'a' })).toThrow(/duplicate consumer/);
  });
});
