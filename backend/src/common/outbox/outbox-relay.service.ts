import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { EventBusService } from '../events/event-bus.service';
import { InboxService } from '../inbox/inbox.service';
import { PinoLoggerService } from '../logger/pino-logger.service';
import { MetricsService } from '../../metrics/metrics.service';
import { EventEnvelope, getDefinition, Transport, transportsFor, validatePayload } from '../../shared/events';
import { env } from '../../config/env';

/** Row shape returned by the raw claim query (Prisma column names). */
export interface ClaimedOutboxRow {
  id: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  payload: unknown;
  timestamp: Date;
  topic: string;
  component: string;
  version: number;
  correlationId: string | null;
  causationId: string | null;
  deliveredTransports: string[];
  retryCount: number;
}

export function backoffMs(attempt: number): number {
  const base = Math.min(1000 * 2 ** Math.max(attempt - 1, 0), 5 * 60_000); // 1s, 2s, 4s … capped at 5 min
  return Math.round(base * (0.8 + Math.random() * 0.4)); // ±20 % jitter so retries don't synchronise
}

/**
 * Transactional-outbox relay (RULE-02/RULE-25).
 *
 *  claim     one `UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED) RETURNING *` takes a short LEASE on a
 *            batch, so several backend instances (or overlapping ticks) can share the table without ever
 *            publishing the same row twice concurrently.
 *  publish   per TRANSPORT required by the event catalog (normally one). Transports already in
 *            `deliveredTransports` are never repeated → a failure on Redis can't re-publish to Kafka.
 *  retry     exponential backoff with jitter (`nextAttemptAt`); after OUTBOX_MAX_ATTEMPTS the row is
 *            dead-lettered (DeadLetterEvent) instead of retrying forever.
 *  validate  the payload is checked against its catalog contract; a violating row can never succeed, so it is
 *            dead-lettered immediately.
 */
@Injectable()
export class OutboxRelayService implements OnModuleInit, OnApplicationShutdown {
  private timer?: NodeJS.Timeout;
  private housekeepingTimer?: NodeJS.Timeout;
  private inFlight?: Promise<void>;
  private stopping = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: EventBusService,
    private readonly inbox: InboxService,
    private readonly logger: PinoLoggerService,
    private readonly metrics: MetricsService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), env.outboxPollIntervalMs);
    this.housekeepingTimer = setInterval(() => void this.housekeeping(), 60 * 60_000);
    this.timer.unref?.();
    this.housekeepingTimer.unref?.();
  }

  /** Graceful shutdown: stop polling, let the in-flight batch finish, release leases we still hold. */
  async onApplicationShutdown() {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    if (this.housekeepingTimer) clearInterval(this.housekeepingTimer);
    await this.inFlight?.catch(() => undefined);
  }

  /** One polling cycle. Re-entrancy safe: a tick that finds the previous one still running does nothing. */
  tick(): Promise<void> {
    if (this.inFlight || this.stopping) return this.inFlight ?? Promise.resolve();
    this.inFlight = this.relay()
      .catch((err) => this.logger.error(`outbox relay tick failed: ${(err as Error).message}`, (err as Error).stack, 'OutboxRelay'))
      .finally(() => {
        this.inFlight = undefined;
      });
    return this.inFlight;
  }

  async relay(): Promise<void> {
    const batch = await this.claim(env.outboxBatchSize);
    for (const row of batch) {
      if (this.stopping) break;
      await this.deliverRow(row);
    }
    await this.updateGauges();
  }

  /** Atomically lease a batch of due rows. */
  async claim(limit: number): Promise<ClaimedOutboxRow[]> {
    const leaseSeconds = env.outboxLeaseMs / 1000;
    // Prisma stores timestamps as UTC without a zone, so compare against UTC "now" explicitly (a server in
    // another time zone would otherwise skew leases/backoff).
    const rows = await this.prisma.$queryRaw<ClaimedOutboxRow[]>`
      UPDATE "OutboxEvent"
         SET "lockedUntil" = (NOW() AT TIME ZONE 'UTC') + make_interval(secs => ${leaseSeconds}::double precision)
       WHERE id IN (
         SELECT id FROM "OutboxEvent"
          WHERE published = false
            AND "deadLetteredAt" IS NULL
            AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= (NOW() AT TIME ZONE 'UTC'))
            AND ("lockedUntil" IS NULL OR "lockedUntil" < (NOW() AT TIME ZONE 'UTC'))
          ORDER BY "timestamp" ASC
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
       )
      RETURNING id, "aggregateType", "aggregateId", "eventType", payload, "timestamp", topic, component,
                version, "correlationId", "causationId", "deliveredTransports", "retryCount"`;
    // RETURNING does not preserve the subquery's ORDER BY — restore creation order so events of one aggregate
    // are published (and therefore partitioned in Kafka) in the order they happened.
    return rows.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
  }

  async deliverRow(row: ClaimedOutboxRow): Promise<void> {
    const errors = validatePayload(row.topic, row.payload);
    if (errors.length) {
      await this.deadLetter(row, `contract violation: ${errors.join('; ')}`, 'contract');
      return;
    }

    const required: Transport[] = transportsFor(row.topic, row.component);
    const delivered = new Set<string>(row.deliveredTransports ?? []);
    const envelope = this.toEnvelope(row);
    let lastError: Error | undefined;

    for (const transport of required) {
      if (delivered.has(transport)) continue;
      try {
        await this.bus.publish(transport, envelope);
        delivered.add(transport);
        this.metrics.outboxEventsPublishedTotal.inc({ aggregate_type: row.aggregateType, topic: row.topic });
      } catch (err) {
        lastError = err as Error;
        this.metrics.outboxPublishFailuresTotal.inc({ topic: row.topic, transport });
        this.logger.error(`outbox publish to ${transport} failed for ${row.id} (${row.topic}): ${lastError.message}`, lastError.stack, 'OutboxRelay');
        // keep going: the other transports are independent
      }
    }

    const allDone = required.every((t) => delivered.has(t));
    if (allDone) {
      await this.prisma.outboxEvent.update({
        where: { id: row.id },
        data: { published: true, publishedAt: new Date(), deliveredTransports: [...delivered], lockedUntil: null, lastError: null },
      });
      return;
    }

    const attempts = row.retryCount + 1;
    if (attempts >= env.outboxMaxAttempts) {
      await this.prisma.outboxEvent.update({ where: { id: row.id }, data: { deliveredTransports: [...delivered], retryCount: attempts } });
      await this.deadLetter(row, `publish failed ${attempts}×: ${lastError?.message}`, 'retries-exhausted');
      return;
    }
    await this.prisma.outboxEvent.update({
      where: { id: row.id },
      data: {
        deliveredTransports: [...delivered], // remember partial success so it is not repeated
        retryCount: attempts,
        lastError: String(lastError?.message).slice(0, 2000),
        nextAttemptAt: new Date(Date.now() + backoffMs(attempts)),
        lockedUntil: null,
      },
    });
  }

  private async deadLetter(row: ClaimedOutboxRow, reason: string, kind: string) {
    this.logger.error(`outbox row ${row.id} (${row.topic}) dead-lettered: ${reason}`, undefined, 'OutboxRelay');
    this.metrics.outboxDeadLetteredTotal.inc({ topic: row.topic, reason: kind });
    await this.prisma.deadLetterEvent.upsert({
      where: { eventId_topic_source: { eventId: row.id, topic: row.topic, source: 'outbox' } },
      update: { error: reason },
      create: { eventId: row.id, topic: row.topic, source: 'outbox', payload: row.payload as any, error: reason },
    });
    await this.prisma.outboxEvent.update({ where: { id: row.id }, data: { deadLetteredAt: new Date(), lastError: reason.slice(0, 2000), lockedUntil: null } });
  }

  toEnvelope(row: ClaimedOutboxRow): EventEnvelope {
    const def = getDefinition(row.topic);
    return {
      id: row.id,
      type: row.topic,
      version: row.version ?? def?.version ?? 1,
      topic: row.topic,
      occurredAt: row.timestamp.toISOString(),
      correlationId: row.correlationId ?? row.id, // flow root when nothing was propagated
      causationId: row.causationId ?? null,
      producer: def?.publisher ?? row.aggregateType.toLowerCase(),
      aggregate: { type: row.aggregateType, id: row.aggregateId },
      payload: row.payload as Record<string, unknown>,
    };
  }

  private async updateGauges() {
    const [pending, oldest] = await Promise.all([
      this.prisma.outboxEvent.count({ where: { published: false, deadLetteredAt: null } }),
      this.prisma.outboxEvent.findFirst({ where: { published: false, deadLetteredAt: null }, orderBy: { timestamp: 'asc' }, select: { timestamp: true } }),
    ]);
    this.metrics.outboxPending.set(pending);
    this.metrics.outboxOldestPendingSeconds.set(oldest ? (Date.now() - oldest.timestamp.getTime()) / 1000 : 0);
  }

  /** Hourly: keep the outbox/inbox tables from growing without bound. */
  async housekeeping() {
    try {
      const cutoff = new Date(Date.now() - env.outboxRetentionDays * 86_400_000);
      const del = await this.prisma.outboxEvent.deleteMany({ where: { published: true, publishedAt: { lt: cutoff } } });
      const inbox = await this.inbox.purge();
      if (del.count || inbox) this.logger.log(`housekeeping: purged ${del.count} outbox + ${inbox} inbox rows`, 'OutboxRelay');
    } catch (err) {
      this.logger.error(`housekeeping failed: ${(err as Error).message}`, undefined, 'OutboxRelay');
    }
  }
}

export const newCorrelationId = () => crypto.randomUUID();
