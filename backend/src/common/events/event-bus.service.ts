import { Injectable, OnApplicationBootstrap, OnApplicationShutdown } from '@nestjs/common';
import { CommunicationProtocolEnum, DaprClient, DaprPubSubStatusEnum, DaprServer } from '@dapr/dapr';
import { PinoLoggerService } from '../logger/pino-logger.service';
import { MetricsService } from '../../metrics/metrics.service';
import { PrismaService } from '../prisma/prisma.service';
import { InboxBusyError, InboxService } from '../inbox/inbox.service';
import { assertEnvelope, dlqTopicFor, EventEnvelope, getDefinition, Transport, transportsFor } from '../../shared/events';
import { env } from '../../config/env';

/** What consumers receive. Alias kept so existing projectors compile unchanged. */
export type DomainEvent = EventEnvelope<Record<string, any>>;

export type EventHandler = (event: DomainEvent) => Promise<void> | void;

export interface SubscribeOptions {
  /** Stable Inbox scope for this consumer (idempotency + per-consumer retry). Defaults to "<topic>#<n>". */
  consumer?: string;
}

interface Consumer {
  name: string;
  handler: EventHandler;
}

/** Dapr component names (infra/dapr/components): Kafka = durable backbone, Redis Streams = immediate updates. */
const PUBSUB: Record<Transport, string> = { kafka: 'pubsub.durable', redis: 'pubsub.immediate' };

/** At least one consumer failed; the transport must RETRY (consumers that already succeeded are skipped by the Inbox). */
export class ConsumerFailedError extends Error {
  constructor(public readonly failures: { consumer: string; error: Error }[]) {
    super(`consumer(s) failed: ${failures.map((f) => `${f.consumer}: ${f.error.message}`).join('; ')}`);
  }
}

/**
 * Transport adapter around the OFFICIAL Dapr Node.js SDK.
 *
 *  publish   DaprClient.pubsub.publish → sidecar → Kafka / Redis Streams (chosen per event by the event catalog)
 *  subscribe DaprServer.pubsub.subscribeWithOptions → the sidecar pushes events to the SDK server (DAPR_APP_PORT);
 *            the callback's return value is the ACK contract:
 *               SUCCESS  every consumer finished (or the event was a duplicate)
 *               RETRY    a consumer failed / is busy  → the broker re-delivers (Dapr resiliency policy applies)
 *               DROP     poison message (bad envelope) → sidecar forwards it to dlq.<topic>
 *
 * With DAPR_ENABLED=false (unit tests / running without a sidecar) publish() delivers in-process instead.
 * When Dapr IS enabled a failed publish THROWS — the outbox row stays pending and is retried. (The previous
 * implementation delivered locally and marked the row published, silently losing the event for every other
 * consumer.)
 */
@Injectable()
export class EventBusService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly consumers = new Map<string, Consumer[]>();
  private client?: DaprClient;
  private server?: DaprServer;
  /** What was registered with the Dapr SDK server (for /api/health/events and docs). */
  private readonly registered: { topic: string; pubsub: string; transport: Transport; deadLetterTopic: string }[] = [];
  private serverListening = false;

  constructor(
    private readonly logger: PinoLoggerService,
    private readonly metrics: MetricsService,
    private readonly inbox: InboxService,
    private readonly prisma: PrismaService,
  ) {}

  subscribe(topic: string, handler: EventHandler, options: SubscribeOptions = {}): void {
    const list = this.consumers.get(topic) ?? [];
    const name = options.consumer ?? `${topic}#${list.length + 1}`;
    if (list.some((c) => c.name === name)) throw new Error(`duplicate consumer "${name}" on topic "${topic}"`);
    list.push({ name, handler });
    this.consumers.set(topic, list);
  }

  topics(): string[] {
    return [...this.consumers.keys()];
  }

  /** Publish ONE envelope to ONE transport. Throws on failure (the caller — the outbox relay — retries). */
  async publish(transport: Transport, envelope: EventEnvelope): Promise<void> {
    if (!env.daprEnabled) {
      await this.deliver(envelope.topic, envelope, transport);
      return;
    }
    const timer = this.metrics.daprPublishDurationMs.startTimer({ component: PUBSUB[transport], topic: envelope.topic });
    try {
      await this.getClient().pubsub.publish(PUBSUB[transport], envelope.topic, envelope, {
        contentType: 'application/json',
        metadata: {
          partitionKey: envelope.aggregate.id, // Kafka: events of one aggregate stay ordered
          'cloudevent.id': envelope.id, // CloudEvent id == our event id (broker-level dedupe/trace)
          'cloudevent.type': envelope.type,
        },
      });
      timer();
    } catch (err) {
      timer();
      throw err;
    }
  }

  /**
   * Run every consumer of the topic. Each is wrapped in its own Inbox scope, so a retry of the whole event only
   * re-runs the consumers that have not succeeded yet, and a duplicate delivery runs none of them.
   */
  async deliver(topic: string, envelope: EventEnvelope, transport: Transport | 'local' = 'local'): Promise<'processed' | 'duplicate'> {
    const list = this.consumers.get(topic) ?? [];
    const failures: { consumer: string; error: Error }[] = [];
    let ran = 0;
    for (const c of list) {
      try {
        const r = await this.inbox.process(c.name, envelope.id, topic, () => c.handler(envelope as DomainEvent));
        if (r === 'processed') ran++;
      } catch (error) {
        if (error instanceof InboxBusyError) throw error; // another worker holds it → RETRY, not a handler failure
        failures.push({ consumer: c.name, error: error as Error });
        this.logger.error(`consumer "${c.name}" failed on ${topic} (${envelope.id}): ${(error as Error).message}`, undefined, 'EventBus');
      }
    }
    if (failures.length) {
      this.metrics.eventDeliveriesTotal.inc({ topic, transport, status: 'failed' });
      throw new ConsumerFailedError(failures);
    }
    const result = list.length > 0 && ran === 0 ? 'duplicate' : 'processed';
    this.metrics.eventDeliveriesTotal.inc({ topic, transport, status: result });
    return result;
  }

  // ───────────────────────── Dapr SDK server (subscriptions) ─────────────────────────

  async onApplicationBootstrap(): Promise<void> {
    if (!env.daprEnabled) {
      this.logger.log('DAPR_ENABLED=false — events are delivered in-process only', 'EventBus');
      return;
    }
    const server = new DaprServer({
      serverHost: '0.0.0.0',
      serverPort: String(env.daprAppPort),
      communicationProtocol: CommunicationProtocolEnum.HTTP,
      clientOptions: { daprHost: env.daprHost, daprPort: String(env.daprHttpPort) },
    });

    for (const topic of this.topics()) {
      for (const transport of transportsFor(topic)) {
        const pubsub = PUBSUB[transport];
        // Main subscription: the callback's status IS the ack. deadLetterTopic = where the sidecar sends
        // messages whose retries are exhausted (or that we DROP).
        await server.pubsub.subscribeWithOptions(pubsub, topic, {
          callback: (data: any) => this.onTransportMessage(topic, transport, data),
          deadLetterTopic: dlqTopicFor(topic),
        });
        this.registered.push({ topic, pubsub, transport, deadLetterTopic: dlqTopicFor(topic) });
        // The dead-letter topic is an ordinary topic: subscribe to it to persist + alert.
        await server.pubsub.subscribeWithOptions(pubsub, dlqTopicFor(topic), {
          callback: (data: any) => this.onDeadLetter(topic, data),
        });
      }
    }
    await server.start();
    this.server = server;
    this.serverListening = true;
    this.logger.log(`Dapr SDK server listening on :${env.daprAppPort}; subscribed to ${this.topics().length} topic(s) (+ dlq.*)`, 'EventBus');
  }

  private async onTransportMessage(topic: string, transport: Transport, data: any): Promise<DaprPubSubStatusEnum> {
    const envelope = unwrap(data);
    const problems = assertEnvelope(envelope);
    if (problems.length) {
      this.logger.error(`dropping malformed event on ${topic}: ${problems.join(', ')}`, undefined, 'EventBus');
      this.metrics.eventDeliveriesTotal.inc({ topic, transport, status: 'dropped' });
      return DaprPubSubStatusEnum.DROP; // poison message → dlq.<topic>, never retried forever
    }
    const def = getDefinition(topic);
    if (def && envelope.version > def.version) {
      // A newer producer than this consumer understands: retry (a rolling deploy will catch up) rather than mis-handle.
      this.logger.warn(`event ${envelope.id} has version ${envelope.version} > supported ${def.version}`, 'EventBus');
      return DaprPubSubStatusEnum.RETRY;
    }
    try {
      await this.deliver(topic, envelope, transport);
      return DaprPubSubStatusEnum.SUCCESS;
    } catch (err) {
      this.logger.warn(`requesting retry for ${topic} (${envelope.id}): ${(err as Error).message}`, 'EventBus');
      return DaprPubSubStatusEnum.RETRY; // NOT acknowledged — the broker redelivers
    }
  }

  private async onDeadLetter(originalTopic: string, data: any): Promise<DaprPubSubStatusEnum> {
    const envelope = unwrap(data);
    this.metrics.deadLetterEventsTotal.inc({ topic: originalTopic });
    this.logger.error(`DEAD LETTER on ${originalTopic}: ${envelope?.id ?? 'unknown id'}`, undefined, 'EventBus');
    try {
      await this.prisma.deadLetterEvent.upsert({
        where: { eventId_topic_source: { eventId: envelope?.id ?? 'unknown', topic: originalTopic, source: 'transport' } },
        update: {},
        create: { eventId: envelope?.id ?? 'unknown', topic: originalTopic, source: 'transport', payload: (envelope ?? data ?? {}) as any, error: 'retries exhausted or dropped by consumer' },
      });
    } catch (err) {
      return DaprPubSubStatusEnum.RETRY; // couldn't persist the evidence — try again
    }
    return DaprPubSubStatusEnum.SUCCESS;
  }

  // ───────────────────────── introspection (health endpoint, tests) ─────────────────────────

  /** What this process has subscribed to through the Dapr SDK. */
  status() {
    return {
      daprEnabled: env.daprEnabled,
      serverListening: this.serverListening,
      appPort: env.daprAppPort,
      sidecar: `${env.daprHost}:${env.daprHttpPort}`,
      topics: this.topics(),
      subscriptions: [...this.registered],
    };
  }

  /** Is the Dapr sidecar answering? (`DaprClient.health.isHealthy`, bounded to `timeoutMs` so a hung sidecar can't hang the probe.) */
  async sidecarHealthy(timeoutMs = 2000): Promise<boolean> {
    if (!env.daprEnabled) return false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.getClient().health.isHealthy(),
        new Promise<boolean>((resolve) => { timer = setTimeout(() => resolve(false), timeoutMs); }),
      ]);
    } catch {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.serverListening = false;
    try {
      await this.server?.stop();
      await this.client?.stop();
    } catch {
      /* shutting down anyway */
    }
  }

  private getClient(): DaprClient {
    this.client ??= new DaprClient({ daprHost: env.daprHost, daprPort: String(env.daprHttpPort), communicationProtocol: CommunicationProtocolEnum.HTTP });
    return this.client;
  }
}

/** Dapr hands over either the bare data or a CloudEvent (`{ data: ... }`) depending on how it was published. */
function unwrap(data: any): EventEnvelope {
  if (data && typeof data === 'object' && data.data && typeof data.data === 'object' && 'specversion' in data) return data.data;
  return data;
}
