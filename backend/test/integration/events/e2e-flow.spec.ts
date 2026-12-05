// End-to-end (in-process transport): outbox row → relay → bus → Inbox → consumer → BullMQ (real Redis) →
// processor → worker thread renders the PDF → certificate.issued outbox row → notification consumer.
process.env.DAPR_ENABLED = 'false';
const TEST_REDIS_HOST = process.env.TEST_REDIS_HOST ?? '127.0.0.1';
const TEST_REDIS_PORT = Number(process.env.TEST_REDIS_PORT ?? 6390);
process.env.REDIS_URL = `redis://${TEST_REDIS_HOST}:${TEST_REDIS_PORT}`;

import Redis from 'ioredis';
import { EventBusService } from '../../../src/common/events/event-bus.service';
import { InboxService } from '../../../src/common/inbox/inbox.service';
import { OutboxRelayService } from '../../../src/common/outbox/outbox-relay.service';
import { JobQueues } from '../../../src/common/queue/job-queues.service';
import { CertificateProcessor } from '../../../src/common/queue/certificate.processor';
import { CpuPool } from '../../../src/common/queue/cpu-pool.service';
import { QueueModule } from '../../../src/common/queue/queue.module';
import { MetricsService } from '../../../src/metrics/metrics.service';
import { createFakePrisma, stubLogger } from '../../helpers/fake-prisma';

jest.setTimeout(40_000);

const BLOCKED = (what: string) =>
  `BLOCKED: ${what} is not reachable at ${TEST_REDIS_HOST}:${TEST_REDIS_PORT}. Start the isolated test infrastructure first: npm run test:infra:up`;

// Integration tests REQUIRE their infrastructure: a missing Redis is a hard failure (non-zero exit), never a silent pass.
beforeAll(async () => {
  const r = new Redis({ host: TEST_REDIS_HOST, port: TEST_REDIS_PORT, lazyConnect: true, retryStrategy: () => null, maxRetriesPerRequest: 0 });
  try { await r.connect(); await r.flushdb(); } catch { throw new Error(BLOCKED('Redis')); } finally { r.disconnect(); }
});

const waitFor = async (cond: () => boolean, ms = 15_000) => { const end = Date.now() + ms; while (Date.now() < end) { if (cond()) return; await new Promise((r) => setTimeout(r, 50)); } throw new Error('timed out'); };

it('enrollment.completed → one certificate job → PDF rendered in a worker thread → certificate.issued event — and a duplicate event changes nothing', async () => {
  const prisma = createFakePrisma();
  const metrics = new MetricsService();
  const inbox = new InboxService(prisma, metrics);
  const bus = new EventBusService(stubLogger, metrics, inbox, prisma);
  const relay = new OutboxRelayService(prisma, bus, inbox, stubLogger, metrics);
  const queues = new JobQueues(stubLogger, metrics);
  const pool = new CpuPool(metrics);
  const email: any = { send: jest.fn(async () => undefined) };
  const storage: any = { getActiveAdapter: async () => ({ acceptsAnyFile: true }), save: jest.fn(async () => ({ id: 'asset-1' })) };

  // fake domain data the processor reads
  prisma.db.enrollment = [{ id: 'enr-1', userId: 'u1', courseId: 'c1', status: 'COMPLETED', completedAt: new Date(), certificateIssuedAt: null }];
  const origFindUnique = prisma.enrollment.findUnique;
  prisma.enrollment.findUnique = async (args: any) => {
    const e = await origFindUnique(args);
    return e && { ...e, user: { id: 'u1', email: 'ada@example.com', firstName: 'Ada', lastName: 'Lovelace' }, course: { title: 'Engines', creator: { firstName: 'C', lastName: 'B' }, sections: [{ lessons: [{ durationSeconds: 600 }] }] } };
  };
  prisma.$transaction = async (arg: any) => (typeof arg === 'function' ? arg(prisma) : Promise.all(arg));

  const processor = new CertificateProcessor(prisma, email, stubLogger, storage, queues, pool);
  processor.onModuleInit();
  new QueueModule(bus, queues).onModuleInit();

  const notified: string[] = [];
  bus.subscribe('certificate.issued', (e) => { notified.push(e.payload.certificateCode as string); }, { consumer: 'notification-inbox-projector' });

  const emit = async () => {
    await prisma.outboxEvent.create({ data: { aggregateType: 'Enrollment', aggregateId: 'enr-1', eventType: 'EnrollmentCompletedEvent', payload: { enrollmentId: 'enr-1', userId: 'u1', courseId: 'c1', progress: 1 }, timestamp: new Date(), topic: 'enrollment.completed', component: 'durable' } });
    await relay.relay();
  };

  await emit();
  await waitFor(() => notified.length === 1 || prisma.db.outboxEvent.some((r: any) => r.topic === 'certificate.issued'));
  await relay.relay(); // publish the certificate.issued row the processor wrote
  await waitFor(() => notified.length === 1);

  expect(storage.save).toHaveBeenCalledTimes(1);
  expect(storage.save.mock.calls[0][0].file.buffer.subarray(0, 4).toString()).toBe('%PDF'); // a real PDF came out of the worker thread
  expect(storage.save.mock.calls[0][0]).toMatchObject({ category: 'DOCUMENT', purpose: 'CERTIFICATE', ownerId: 'u1' });
  expect(prisma.db.enrollment[0]).toMatchObject({ certificateAssetId: 'asset-1' });
  expect(prisma.db.enrollment[0].certificateIssuedAt).toBeInstanceOf(Date);
  expect(email.send).toHaveBeenCalledTimes(1);
  expect(notified).toEqual(['MH-' + 'enr-1'.slice(-10).toUpperCase()]);

  // duplicate delivery of the SAME completion (new outbox row simulating a replay with the same business key)
  await emit();
  await new Promise((r) => setTimeout(r, 800));
  expect(storage.save).toHaveBeenCalledTimes(1); // no second PDF
  expect(email.send).toHaveBeenCalledTimes(1); // no second email

  await queues.onModuleDestroy();
  await pool.onModuleDestroy();
});
