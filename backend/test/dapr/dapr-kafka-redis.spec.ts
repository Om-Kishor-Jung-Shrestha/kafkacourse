/**
 * END-TO-END through the real infrastructure, using the same code the application runs:
 *
 *   EventBusService.publish ─ DaprClient ─► Dapr sidecar ─► Kafka (pubsub.durable) / Redis Streams (pubsub.immediate)
 *   ◄─ DaprServer (subscribeWithOptions) ◄─ sidecar ◄─ broker ──► consumers (wrapped in the Inbox)
 *
 * Only the database is a fake (in-memory Inbox + a recorder for dead letters).
 * Each test publishes with a UNIQUE event id and polls until the consumer saw it, so consumer-group join time
 * and redelivery backoff never make the result depend on a fixed sleep.
 */
import { EventBusService } from '../../src/common/events/event-bus.service';
import { InboxService } from '../../src/common/inbox/inbox.service';
import { MetricsService } from '../../src/metrics/metrics.service';
import { EventEnvelope } from '../../src/shared/events';
import { createFakePrisma, stubLogger } from '../helpers/fake-prisma';

const KAFKA_TOPIC = 'course.updated'; // catalog → Kafka
const REDIS_TOPIC = 'cache.invalidate'; // catalog → Redis Streams

const uid = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const envelope = (topic: string, over: Partial<EventEnvelope> = {}): EventEnvelope => ({
  id: uid(), type: topic, version: 1, topic, occurredAt: new Date().toISOString(), correlationId: uid(), causationId: null,
  producer: 'dapr-e2e', aggregate: { type: 'Test', id: 'agg-' + topic }, payload: { marker: 'e2e' }, ...over,
});

async function eventually<T>(probe: () => T | undefined | false, ms: number, what: string, every = 500): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const v = probe();
    if (v) return v as T;
    if (Date.now() > deadline) throw new Error(`Timed out after ${ms}ms waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, every));
  }
}

describe('Dapr SDK + Kafka + Redis Streams (real sidecar)', () => {
  const prisma = createFakePrisma();
  const deadLetters: { eventId: string; topic: string }[] = [];
  const busPrisma: any = { ...prisma, deadLetterEvent: { upsert: jest.fn(async (args: any) => { deadLetters.push({ eventId: args.create.eventId, topic: args.create.topic }); return {}; }) } };
  const metrics = new MetricsService();
  const bus = new EventBusService(stubLogger, metrics, new InboxService(prisma, metrics), busPrisma);

  const seen = { kafka: new Map<string, number>(), redis: new Map<string, number>() };
  const failOnce = new Set<string>(); // event ids whose FIRST delivery fails
  const bump = (m: Map<string, number>, id: string) => m.set(id, (m.get(id) ?? 0) + 1);

  beforeAll(async () => {
    bus.subscribe(KAFKA_TOPIC, async (e) => {
      bump(seen.kafka, e.id);
      if (failOnce.has(e.id) && seen.kafka.get(e.id) === 1) throw new Error('simulated consumer failure');
    }, { consumer: 'e2e-kafka' });
    bus.subscribe(REDIS_TOPIC, async (e) => { bump(seen.redis, e.id); }, { consumer: 'e2e-redis' });

    // Starts the SDK server (opens DAPR_APP_PORT so the sidecar can fetch /dapr/subscribe) and registers every subscription.
    await bus.onApplicationBootstrap().catch((e) => {
      throw new Error(`BLOCKED: could not start the Dapr SDK server / reach the sidecar at ${process.env.DAPR_HOST}:${process.env.DAPR_HTTP_PORT}. Start the stack: ./scripts/test.sh events\n${e}`);
    });
    let healthy = false;
    for (let i = 0; i < 60 && !healthy; i++) { healthy = await bus.sidecarHealthy(2000); if (!healthy) await new Promise((r) => setTimeout(r, 1000)); }
    if (!healthy) throw new Error(`BLOCKED: Dapr sidecar at ${process.env.DAPR_HOST}:${process.env.DAPR_HTTP_PORT} is not healthy`);
  });
  afterAll(async () => { await bus.onApplicationShutdown(); });

  /** Publish a fresh event every 2s until the consumer saw one (the consumer group may still be joining). */
  async function publishUntilSeen(transport: 'kafka' | 'redis', topic: string, store: Map<string, number>, make: () => EventEnvelope = () => envelope(topic)) {
    const sent: EventEnvelope[] = [];
    let id: string | undefined;
    const deadline = Date.now() + 90_000;
    while (!id) {
      const e = make(); sent.push(e);
      await bus.publish(transport, e);
      const until = Date.now() + 2000;
      while (Date.now() < until && !id) { id = sent.map((s) => s.id).find((x) => store.has(x)); if (!id) await new Promise((r) => setTimeout(r, 250)); }
      if (Date.now() > deadline) throw new Error(`no ${transport} delivery for ${topic} within 90s (sent ${sent.length})`);
    }
    return sent.find((s) => s.id === id)!;
  }

  it('the SDK server registered Kafka subscriptions on pubsub.durable and Redis on pubsub.immediate (+ dead-letter topics)', () => {
    const subs = bus.status().subscriptions;
    expect(subs.find((s) => s.topic === KAFKA_TOPIC)).toMatchObject({ pubsub: 'pubsub.durable', transport: 'kafka', deadLetterTopic: `dlq.${KAFKA_TOPIC}` });
    expect(subs.find((s) => s.topic === REDIS_TOPIC)).toMatchObject({ pubsub: 'pubsub.immediate', transport: 'redis' });
    expect(bus.status().serverListening).toBe(true);
  });

  it('KAFKA: an event published through the Dapr SDK reaches its consumer exactly once (Inbox-deduplicated)', async () => {
    const delivered = await publishUntilSeen('kafka', KAFKA_TOPIC, seen.kafka);
    await new Promise((r) => setTimeout(r, 1500)); // a duplicate delivery, if any, would land by now
    expect(seen.kafka.get(delivered.id)).toBe(1);
  });

  it('REDIS STREAMS: an event published through the Dapr SDK reaches its consumer', async () => {
    const delivered = await publishUntilSeen('redis', REDIS_TOPIC, seen.redis);
    expect(seen.redis.get(delivered.id)).toBe(1);
  });

  it('RETRY: a consumer that fails the first time is redelivered by the broker + Dapr resiliency and then succeeds', async () => {
    // Register the failure for the event we are about to send (id is chosen before publishing).
    const fixed = envelope(KAFKA_TOPIC);
    failOnce.add(fixed.id);
    await bus.publish('kafka', fixed);
    await eventually(() => (seen.kafka.get(fixed.id) ?? 0) >= 2, 90_000, 'a second (retried) delivery of the failed event');
    expect(seen.kafka.get(fixed.id)).toBeGreaterThanOrEqual(2);
  });

  it('POISON MESSAGE: a malformed event is DROPped, forwarded by the sidecar to dlq.<topic>, and persisted as a dead letter', async () => {
    // Publish something that is NOT an event envelope straight through the SDK (bypassing our own validation).
    const { DaprClient, CommunicationProtocolEnum } = await import('@dapr/dapr');
    const raw = new DaprClient({ daprHost: process.env.DAPR_HOST!, daprPort: process.env.DAPR_HTTP_PORT!, communicationProtocol: CommunicationProtocolEnum.HTTP });
    await raw.pubsub.publish('pubsub.durable', KAFKA_TOPIC, { definitely: 'not an envelope' });
    const dead = await eventually(() => deadLetters.find((d) => d.topic === KAFKA_TOPIC), 90_000, `a dead letter for ${KAFKA_TOPIC}`);
    expect(dead.topic).toBe(KAFKA_TOPIC);
    await raw.stop();
  });
});
