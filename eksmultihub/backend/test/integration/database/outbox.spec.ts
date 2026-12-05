/**
 * Real PostgreSQL (docker-compose.test.yml). Verifies what the in-memory fake can NOT: the raw
 * `UPDATE … FOR UPDATE SKIP LOCKED … RETURNING` claim query and transactional atomicity of the outbox.
 */
import { PrismaClient } from '@prisma/client';
import { OutboxRelayService } from '../../../src/common/outbox/outbox-relay.service';
import { MetricsService } from '../../../src/metrics/metrics.service';
import { stubLogger } from '../../helpers/fake-prisma';

const url = process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:5434/multihub_test';
const prisma = new PrismaClient({ datasources: { db: { url } } });
const relay = new OutboxRelayService(prisma as any, {} as any, {} as any, stubLogger, new MetricsService());

const ago = (ms: number) => new Date(Date.now() - ms);
const row = (n: number, extra: Record<string, unknown> = {}) => ({
  aggregateType: 'Course',
  aggregateId: `agg-${n}`,
  eventType: 'CourseUpdatedEvent',
  payload: { courseId: `c-${n}` },
  topic: 'course.updated',
  component: 'durable',
  timestamp: ago(10_000 - n * 100), // strictly increasing creation order
  ...extra,
});

beforeAll(async () => {
  const [{ current_database }] = await prisma.$queryRaw<{ current_database: string }[]>`SELECT current_database()`;
  if (!/test/i.test(current_database)) throw new Error(`REFUSING TO RUN against database "${current_database}"`);
});
beforeEach(async () => { await prisma.outboxEvent.deleteMany(); });
afterAll(async () => { await prisma.outboxEvent.deleteMany(); await prisma.$disconnect(); });

describe('Outbox claim (PostgreSQL)', () => {
  it('leases due, unpublished rows in creation order, and a second claim finds nothing (lease held)', async () => {
    await prisma.outboxEvent.createMany({ data: [row(3), row(1), row(2)] });
    const first = await relay.claim(10);
    expect(first.map((r) => r.aggregateId)).toEqual(['agg-1', 'agg-2', 'agg-3']);
    expect(await relay.claim(10)).toEqual([]);
  });

  it('ignores published, dead-lettered and not-yet-due rows', async () => {
    await prisma.outboxEvent.createMany({
      data: [
        row(1, { published: true, publishedAt: new Date() }),
        row(2, { deadLetteredAt: new Date() }),
        row(3, { nextAttemptAt: new Date(Date.now() + 60_000) }),
        row(4),
      ],
    });
    const claimed = await relay.claim(10);
    expect(claimed.map((r) => r.aggregateId)).toEqual(['agg-4']);
  });

  it('re-claims a row whose lease has expired (a crashed relay never strands events)', async () => {
    await prisma.outboxEvent.createMany({ data: [row(1, { lockedUntil: ago(1000) }), row(2, { lockedUntil: new Date(Date.now() + 60_000) })] });
    const claimed = await relay.claim(10);
    expect(claimed.map((r) => r.aggregateId)).toEqual(['agg-1']);
  });

  it('two relays claiming concurrently never receive the same row', async () => {
    await prisma.outboxEvent.createMany({ data: Array.from({ length: 10 }, (_, i) => row(i + 1)) });
    const [a, b] = await Promise.all([relay.claim(5), relay.claim(5)]);
    const ids = [...a, ...b].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(10);
  });

  it('respects the batch limit', async () => {
    await prisma.outboxEvent.createMany({ data: Array.from({ length: 6 }, (_, i) => row(i + 1)) });
    expect(await relay.claim(4)).toHaveLength(4);
  });
});

describe('Outbox transactional atomicity (PostgreSQL)', () => {
  it('rolls back the outbox row when the surrounding transaction fails', async () => {
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.outboxEvent.create({ data: row(1) });
        throw new Error('business rule failed after the event was written');
      }),
    ).rejects.toThrow('business rule failed');
    expect(await prisma.outboxEvent.count()).toBe(0);
  });

  it('commits the outbox row together with the transaction', async () => {
    await prisma.$transaction(async (tx) => { await tx.outboxEvent.create({ data: row(1) }); });
    expect(await prisma.outboxEvent.count()).toBe(1);
  });
});
