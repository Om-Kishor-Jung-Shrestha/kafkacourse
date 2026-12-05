import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MetricsService } from '../../metrics/metrics.service';
import { env } from '../../config/env';

export type InboxResult = 'processed' | 'duplicate';

/** Thrown when another worker currently holds the lease for this (event, consumer). The transport should RETRY later. */
export class InboxBusyError extends Error {
  constructor(consumer: string, eventId: string) {
    super(`event ${eventId} is being processed by another worker for consumer "${consumer}"`);
  }
}

/**
 * Idempotent-consumer ledger (Inbox pattern).
 *
 *   claim row (unique on eventId+consumer) → run handler → mark PROCESSED
 *
 *  - PROCESSED already          → duplicate: handler is NOT run, caller may ACK
 *  - handler throws             → row FAILED, error propagates so the transport does NOT ack and retries
 *  - crashed mid-processing     → lease expires, the next delivery re-claims and re-runs
 *
 * This yields at-least-once DELIVERY with effectively-once BUSINESS PROCESSING per consumer, provided the
 * handler is safe to re-run after a crash between its side effect and the PROCESSED mark (handlers here are
 * upserts / deterministic-id enqueues). It is NOT exactly-once delivery across Kafka/Redis/Postgres.
 */
@Injectable()
export class InboxService {
  constructor(private readonly prisma: PrismaService, private readonly metrics: MetricsService) {}

  async process(consumer: string, eventId: string, topic: string, handler: () => Promise<void> | void): Promise<InboxResult> {
    const claimed = await this.claim(consumer, eventId, topic);
    if (claimed === 'duplicate') {
      this.metrics.inboxEventsTotal.inc({ consumer, result: 'duplicate' });
      return 'duplicate';
    }
    try {
      await handler();
    } catch (err) {
      await this.prisma.inboxEvent
        .update({ where: { eventId_consumer: { eventId, consumer } }, data: { status: 'FAILED', lockedUntil: null, lastError: String((err as Error).message).slice(0, 2000) } })
        .catch(() => undefined);
      this.metrics.inboxEventsTotal.inc({ consumer, result: 'failed' });
      throw err;
    }
    await this.prisma.inboxEvent.update({
      where: { eventId_consumer: { eventId, consumer } },
      data: { status: 'PROCESSED', processedAt: new Date(), lockedUntil: null, lastError: null },
    });
    this.metrics.inboxEventsTotal.inc({ consumer, result: 'processed' });
    return 'processed';
  }

  private async claim(consumer: string, eventId: string, topic: string): Promise<'claimed' | 'duplicate'> {
    const lockedUntil = new Date(Date.now() + env.inboxLeaseMs);
    try {
      await this.prisma.inboxEvent.create({ data: { eventId, consumer, topic, status: 'PROCESSING', attempts: 1, lockedUntil } });
      return 'claimed';
    } catch (err: any) {
      if (err?.code !== 'P2002') throw err; // anything but "unique violation" is a real failure
    }

    const row = await this.prisma.inboxEvent.findUnique({ where: { eventId_consumer: { eventId, consumer } } });
    if (!row) return this.claim(consumer, eventId, topic); // deleted by retention between the two calls — start over
    if (row.status === 'PROCESSED') return 'duplicate';

    // FAILED, or PROCESSING with an expired lease: take it over atomically (only one contender wins).
    const taken = await this.prisma.inboxEvent.updateMany({
      where: { eventId, consumer, OR: [{ status: 'FAILED' }, { status: 'PROCESSING', lockedUntil: { lt: new Date() } }] },
      data: { status: 'PROCESSING', lockedUntil, attempts: { increment: 1 } },
    });
    if (taken.count === 1) return 'claimed';
    this.metrics.inboxEventsTotal.inc({ consumer, result: 'busy' });
    throw new InboxBusyError(consumer, eventId);
  }

  /** Housekeeping: drop PROCESSED rows older than the retention window (duplicates that late are no longer expected). */
  async purge(): Promise<number> {
    const cutoff = new Date(Date.now() - env.inboxRetentionDays * 86_400_000);
    const res = await this.prisma.inboxEvent.deleteMany({ where: { status: 'PROCESSED', updatedAt: { lt: cutoff } } });
    return res.count;
  }
}
