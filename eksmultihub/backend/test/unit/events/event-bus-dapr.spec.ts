/**
 * The Dapr-MODE adapter of EventBusService, with the Dapr SDK replaced by a recording fake (no sidecar, no broker).
 * Proves how the code uses the SDK: which pubsub component per transport, publish options/metadata, what is subscribed
 * (topic + dead-letter topic, per transport from the catalog), and the ack contract of the subscription callback:
 *   SUCCESS = acknowledged · RETRY = redeliver · DROP = poison → sidecar forwards to dlq.<topic>.
 * Real Kafka / Redis behaviour is covered by test/dapr (npm run test:dapr, `./scripts/test.sh events`).
 */
process.env.DAPR_ENABLED = 'true';
process.env.DAPR_HOST = 'sidecar.test';
process.env.DAPR_HTTP_PORT = '3599';
process.env.DAPR_APP_PORT = '3777';

const mockPublish = jest.fn();
const mockSubscribe = jest.fn();
const mockServerStart = jest.fn();
const mockServerStop = jest.fn();
const mockClientStop = jest.fn();
const mockHealthy = jest.fn();
const mockClientCtor = jest.fn();
const mockServerCtor = jest.fn();

jest.mock('@dapr/dapr', () => ({
  CommunicationProtocolEnum: { HTTP: 'http', GRPC: 'grpc' },
  DaprPubSubStatusEnum: { SUCCESS: 'SUCCESS', RETRY: 'RETRY', DROP: 'DROP' },
  DaprClient: function DaprClient(opts: unknown) { mockClientCtor(opts); return { pubsub: { publish: mockPublish }, health: { isHealthy: mockHealthy }, stop: mockClientStop }; },
  DaprServer: function DaprServer(opts: unknown) { mockServerCtor(opts); return { pubsub: { subscribeWithOptions: mockSubscribe }, start: mockServerStart, stop: mockServerStop }; },
}));

import { EventBusService } from '../../../src/common/events/event-bus.service';
import { InboxService } from '../../../src/common/inbox/inbox.service';
import { MetricsService } from '../../../src/metrics/metrics.service';
import { EventEnvelope, transportsFor } from '../../../src/shared/events';
import { createFakePrisma, stubLogger } from '../../helpers/fake-prisma';

const KAFKA_TOPIC = 'course.updated'; // catalog: kafka
const REDIS_TOPIC = 'cache.invalidate'; // catalog: redis

const envelope = (over: Partial<EventEnvelope> = {}): EventEnvelope => ({
  id: 'evt-1', type: KAFKA_TOPIC, version: 1, topic: KAFKA_TOPIC, occurredAt: new Date().toISOString(),
  correlationId: 'corr-1', causationId: null, producer: 'course', aggregate: { type: 'Course', id: 'agg-9' }, payload: { courseId: 'c1' }, ...over,
});

function setup() {
  const prisma = createFakePrisma();
  const deadLetterUpsert = jest.fn().mockResolvedValue({});
  const busPrisma: any = { ...prisma, deadLetterEvent: { upsert: deadLetterUpsert } };
  const metrics = new MetricsService();
  const bus = new EventBusService(stubLogger, metrics, new InboxService(prisma, metrics), busPrisma);
  return { bus, deadLetterUpsert };
}

/** The callback registered with the SDK for (pubsub, topic). */
const callbackFor = (pubsub: string, topic: string): ((data: unknown) => Promise<string>) => {
  const call = mockSubscribe.mock.calls.find((c) => c[0] === pubsub && c[1] === topic);
  if (!call) throw new Error(`no subscription for ${pubsub}/${topic}`);
  return call[2].callback;
};

beforeEach(() => { jest.clearAllMocks(); mockPublish.mockResolvedValue(undefined); mockHealthy.mockResolvedValue(true); });

describe('catalog routing used by the tests', () => {
  it('has one Kafka-only and one Redis-only topic', () => {
    expect(transportsFor(KAFKA_TOPIC)).toEqual(['kafka']);
    expect(transportsFor(REDIS_TOPIC)).toEqual(['redis']);
  });
});

describe('publish (DaprClient.pubsub.publish)', () => {
  it('Kafka events go to the durable component, partitioned by aggregate id, with CloudEvent id/type', async () => {
    const { bus } = setup();
    const e = envelope();
    await bus.publish('kafka', e);
    expect(mockPublish).toHaveBeenCalledWith('pubsub.durable', KAFKA_TOPIC, e, {
      contentType: 'application/json',
      metadata: { partitionKey: 'agg-9', 'cloudevent.id': 'evt-1', 'cloudevent.type': KAFKA_TOPIC },
    });
  });

  it('Redis events go to the immediate (Redis Streams) component', async () => {
    const { bus } = setup();
    await bus.publish('redis', envelope({ type: REDIS_TOPIC, topic: REDIS_TOPIC, payload: { key: 'k' } }));
    expect(mockPublish.mock.calls[0][0]).toBe('pubsub.immediate');
    expect(mockPublish.mock.calls[0][1]).toBe(REDIS_TOPIC);
  });

  it('talks to the configured sidecar (DAPR_HOST / DAPR_HTTP_PORT) over HTTP, creating the client once', async () => {
    const { bus } = setup();
    await bus.publish('kafka', envelope());
    await bus.publish('kafka', envelope({ id: 'evt-2' }));
    expect(mockClientCtor).toHaveBeenCalledTimes(1);
    expect(mockClientCtor).toHaveBeenCalledWith(expect.objectContaining({ daprHost: 'sidecar.test', daprPort: '3599', communicationProtocol: 'http' }));
  });

  it('a failed publish REJECTS (so the outbox relay keeps the row and retries) and never delivers locally', async () => {
    const { bus } = setup();
    const handler = jest.fn();
    bus.subscribe(KAFKA_TOPIC, handler, { consumer: 'c' });
    mockPublish.mockRejectedValue(new Error('sidecar down'));
    await expect(bus.publish('kafka', envelope())).rejects.toThrow('sidecar down');
    expect(handler).not.toHaveBeenCalled();
  });

  it('does not run consumers in-process when Dapr is enabled (delivery happens via the broker)', async () => {
    const { bus } = setup();
    const handler = jest.fn();
    bus.subscribe(KAFKA_TOPIC, handler, { consumer: 'c' });
    await bus.publish('kafka', envelope());
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('subscribe (DaprServer.pubsub.subscribeWithOptions)', () => {
  it('starts the SDK server on DAPR_APP_PORT and registers each topic + its dead-letter topic on the catalog transport', async () => {
    const { bus } = setup();
    bus.subscribe(KAFKA_TOPIC, jest.fn(), { consumer: 'k' });
    bus.subscribe(REDIS_TOPIC, jest.fn(), { consumer: 'r' });
    await bus.onApplicationBootstrap();

    expect(mockServerCtor).toHaveBeenCalledWith(expect.objectContaining({ serverPort: '3777', serverHost: '0.0.0.0', clientOptions: { daprHost: 'sidecar.test', daprPort: '3599' } }));
    expect(mockServerStart).toHaveBeenCalledTimes(1);

    const registered = mockSubscribe.mock.calls.map((c) => `${c[0]}|${c[1]}`).sort();
    expect(registered).toEqual([
      `pubsub.durable|${KAFKA_TOPIC}`, `pubsub.durable|dlq.${KAFKA_TOPIC}`,
      `pubsub.immediate|${REDIS_TOPIC}`, `pubsub.immediate|dlq.${REDIS_TOPIC}`,
    ].sort());
    // the main subscriptions name their dead-letter topic
    expect(mockSubscribe.mock.calls.find((c) => c[1] === KAFKA_TOPIC)![2].deadLetterTopic).toBe(`dlq.${KAFKA_TOPIC}`);
    expect(mockSubscribe.mock.calls.find((c) => c[1] === `dlq.${KAFKA_TOPIC}`)![2].deadLetterTopic).toBeUndefined();
  });

  it('a Kafka-only topic is NOT subscribed on Redis (and vice-versa)', async () => {
    const { bus } = setup();
    bus.subscribe(KAFKA_TOPIC, jest.fn(), { consumer: 'k' });
    await bus.onApplicationBootstrap();
    expect(mockSubscribe.mock.calls.every((c) => c[0] === 'pubsub.durable')).toBe(true);
  });

  it('status() reports what was registered', async () => {
    const { bus } = setup();
    bus.subscribe(KAFKA_TOPIC, jest.fn(), { consumer: 'k' });
    expect(bus.status().serverListening).toBe(false);
    await bus.onApplicationBootstrap();
    const s = bus.status();
    expect(s).toMatchObject({ daprEnabled: true, serverListening: true, appPort: 3777, sidecar: 'sidecar.test:3599', topics: [KAFKA_TOPIC] });
    expect(s.subscriptions).toEqual([{ topic: KAFKA_TOPIC, pubsub: 'pubsub.durable', transport: 'kafka', deadLetterTopic: `dlq.${KAFKA_TOPIC}` }]);
  });

  it('stops the SDK server and client on shutdown', async () => {
    const { bus } = setup();
    bus.subscribe(KAFKA_TOPIC, jest.fn(), { consumer: 'k' });
    await bus.onApplicationBootstrap();
    await bus.publish('kafka', envelope()); // creates the client
    await bus.onApplicationShutdown();
    expect(mockServerStop).toHaveBeenCalled();
    expect(mockClientStop).toHaveBeenCalled();
    expect(bus.status().serverListening).toBe(false);
  });
});

describe('subscription callback = the acknowledgement contract', () => {
  async function boot(handler: jest.Mock) {
    const ctx = setup();
    ctx.bus.subscribe(KAFKA_TOPIC, handler, { consumer: 'k' });
    await ctx.bus.onApplicationBootstrap();
    return { ...ctx, callback: callbackFor('pubsub.durable', KAFKA_TOPIC) };
  }

  it('SUCCESS after every consumer ran', async () => {
    const handler = jest.fn();
    const { callback } = await boot(handler);
    expect(await callback(envelope())).toBe('SUCCESS');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('accepts the CloudEvent wrapper Dapr uses on the wire', async () => {
    const handler = jest.fn();
    const { callback } = await boot(handler);
    expect(await callback({ specversion: '1.0', id: 'x', data: envelope() })).toBe('SUCCESS');
    expect(handler.mock.calls[0][0]).toMatchObject({ id: 'evt-1' });
  });

  it('a duplicate delivery is acknowledged without running consumers again (Inbox idempotency)', async () => {
    const handler = jest.fn();
    const { callback } = await boot(handler);
    expect(await callback(envelope())).toBe('SUCCESS');
    expect(await callback(envelope())).toBe('SUCCESS');
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('RETRY when a consumer fails — and the retry succeeds without re-running consumers that already finished', async () => {
    const handler = jest.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue(undefined);
    const { callback } = await boot(handler);
    expect(await callback(envelope())).toBe('RETRY');
    expect(await callback(envelope())).toBe('SUCCESS');
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('DROP (→ dlq.<topic>) for a malformed envelope; no consumer is invoked', async () => {
    const handler = jest.fn();
    const { callback } = await boot(handler);
    expect(await callback({ not: 'an envelope' })).toBe('DROP');
    expect(await callback(envelope({ id: '' as any }))).toBe('DROP');
    expect(handler).not.toHaveBeenCalled();
  });

  it('RETRY (not DROP) for an event newer than this consumer understands', async () => {
    const handler = jest.fn();
    const { callback } = await boot(handler);
    expect(await callback(envelope({ version: 99 }))).toBe('RETRY');
    expect(handler).not.toHaveBeenCalled();
  });
});

describe('dead-letter subscription', () => {
  async function bootDlq() {
    const ctx = setup();
    ctx.bus.subscribe(KAFKA_TOPIC, jest.fn(), { consumer: 'k' });
    await ctx.bus.onApplicationBootstrap();
    return { ...ctx, dlq: callbackFor('pubsub.durable', `dlq.${KAFKA_TOPIC}`) };
  }

  it('persists the evidence (idempotent upsert keyed by event id + topic + source) and acknowledges', async () => {
    const { dlq, deadLetterUpsert } = await bootDlq();
    expect(await dlq(envelope({ id: 'dead-1' }))).toBe('SUCCESS');
    expect(deadLetterUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { eventId_topic_source: { eventId: 'dead-1', topic: KAFKA_TOPIC, source: 'transport' } },
      update: {},
    }));
  });

  it('RETRY when the evidence could not be stored (never loses a dead letter)', async () => {
    const { dlq, deadLetterUpsert } = await bootDlq();
    deadLetterUpsert.mockRejectedValue(new Error('db down'));
    expect(await dlq(envelope())).toBe('RETRY');
  });
});

describe('sidecarHealthy()', () => {
  it('is true when the SDK health check passes, false when it fails, throws or hangs', async () => {
    const { bus } = setup();
    mockHealthy.mockResolvedValue(true);
    expect(await bus.sidecarHealthy()).toBe(true);
    mockHealthy.mockResolvedValue(false);
    expect(await bus.sidecarHealthy()).toBe(false);
    mockHealthy.mockRejectedValue(new Error('ECONNREFUSED'));
    expect(await bus.sidecarHealthy()).toBe(false);
    mockHealthy.mockReturnValue(new Promise(() => undefined)); // never resolves
    expect(await bus.sidecarHealthy(50)).toBe(false);
  });
});
