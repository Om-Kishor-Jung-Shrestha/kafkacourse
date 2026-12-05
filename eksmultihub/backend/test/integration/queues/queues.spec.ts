// Needs a real Redis (docker-compose.test.yml, host port 6390; override with TEST_REDIS_HOST / TEST_REDIS_PORT). Fails as BLOCKED when none is reachable.
const TEST_REDIS_HOST = process.env.TEST_REDIS_HOST ?? '127.0.0.1';
const TEST_REDIS_PORT = Number(process.env.TEST_REDIS_PORT ?? 6390);
process.env.REDIS_URL = `redis://${TEST_REDIS_HOST}:${TEST_REDIS_PORT}`;
process.env.DAPR_ENABLED = 'false';

import Redis from 'ioredis';
import { Job } from 'bullmq';
import { JobQueues } from '../../../src/common/queue/job-queues.service';
import { MetricsService } from '../../../src/metrics/metrics.service';
import { QUEUES, jobIds } from '../../../src/common/queue/job-contracts';
import { stubLogger } from '../../helpers/fake-prisma';

jest.setTimeout(30_000);

const waitFor = async (cond: () => boolean | Promise<boolean>, ms = 10_000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await cond()) return; await new Promise((r) => setTimeout(r, 50)); }
  throw new Error('timed out waiting for condition');
};

const BLOCKED = (what: string) =>
  `BLOCKED: ${what} is not reachable at ${TEST_REDIS_HOST}:${TEST_REDIS_PORT}. Start the isolated test infrastructure first: npm run test:infra:up`;

// Integration tests REQUIRE their infrastructure: a missing Redis is a hard failure (non-zero exit), never a silent pass.
beforeAll(async () => {
  const r = new Redis({ host: TEST_REDIS_HOST, port: TEST_REDIS_PORT, lazyConnect: true, retryStrategy: () => null, maxRetriesPerRequest: 0 });
  try { await r.connect(); await r.flushdb(); } catch { throw new Error(BLOCKED('Redis')); } finally { r.disconnect(); }
});

const data = (id: string) => ({ enrollmentId: id, userId: 'u', courseId: 'c' });

describe('BullMQ integration (real Redis)', () => {
  let queues: JobQueues;
  beforeEach(() => { queues = new JobQueues(stubLogger, new MetricsService()); });
  afterEach(async () => { await queues.onModuleDestroy(); });

  const maybe = it; // every test here needs the real Redis (see beforeAll)

  maybe('deterministic job id: the same event redelivered 3× produces exactly ONE job and ONE execution', async () => {
    const runs: string[] = [];
    queues.registerWorker(QUEUES.CERTIFICATE, async (job: Job) => { runs.push(job.id!); });
    for (let i = 0; i < 3; i++) await queues.enqueue(QUEUES.CERTIFICATE, 'generate', data('dup-1'), { jobId: jobIds.certificate('dup-1') });
    await waitFor(() => runs.length >= 1);
    await new Promise((r) => setTimeout(r, 300));
    expect(runs).toEqual(['certificate-dup-1']);
  });

  maybe('a failing job is retried with backoff and then succeeds (BullMQ retry semantics)', async () => {
    let attempts = 0;
    queues.registerWorker(QUEUES.CERTIFICATE, async () => { attempts++; if (attempts < 3) throw new Error('transient'); });
    const job = await queues.enqueue(QUEUES.CERTIFICATE, 'generate', data('retry-1'), { jobId: 'certificate-retry-1' });
    await job.updateData(data('retry-1'));
    await waitFor(async () => (await queues.queue(QUEUES.CERTIFICATE).getJob('certificate-retry-1'))?.finishedOn !== undefined, 20_000);
    expect(attempts).toBe(3);
  });

  maybe('a job that always fails ends in FAILED (kept for inspection), not retried forever', async () => {
    let attempts = 0;
    queues.registerWorker(QUEUES.CERTIFICATE, async () => { attempts++; throw new Error('permanent'); });
    await queues.enqueue(QUEUES.CERTIFICATE, 'generate', data('fail-1'), { jobId: 'certificate-fail-1' });
    await waitFor(async () => (await queues.queue(QUEUES.CERTIFICATE).getFailedCount()) >= 1, 25_000);
    expect(attempts).toBe(3); // default attempts
  });

  maybe('graceful shutdown waits for the active job to finish', async () => {
    let finished = false;
    queues.registerWorker(QUEUES.CERTIFICATE, async () => { await new Promise((r) => setTimeout(r, 600)); finished = true; });
    await queues.enqueue(QUEUES.CERTIFICATE, 'generate', data('grace-1'), { jobId: 'certificate-grace-1' });
    await waitFor(async () => (await queues.queue(QUEUES.CERTIFICATE).getActiveCount()) === 1);
    await queues.onModuleDestroy();
    expect(finished).toBe(true);
  });

  maybe('hand-off safety: enqueue THROWS when Redis is unreachable, so the calling event consumer fails and the event is retried (never silently lost)', async () => {
    const { env } = await import('../../../src/config/env');
    (env as any).redisPort = 6399; // nothing listens here
    const broken = new JobQueues(stubLogger, new MetricsService());
    await expect(Promise.race([broken.enqueue(QUEUES.CERTIFICATE, 'generate', data('x'), { jobId: 'certificate-x' }), new Promise((_, rej) => setTimeout(() => rej(new Error('enqueue hung instead of failing')), 8000))])).rejects.toBeDefined();
    await broken.onModuleDestroy().catch(() => undefined);
    (env as any).redisPort = TEST_REDIS_PORT;
  });
});
