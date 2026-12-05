import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job, Queue, Worker } from 'bullmq';
import { env } from '../../config/env';
import { PinoLoggerService } from '../logger/pino-logger.service';
import { MetricsService } from '../../metrics/metrics.service';
import { JobDataMap, QueueName } from './job-contracts';

const STATES = ['waiting', 'active', 'delayed', 'failed', 'completed'] as const;

/**
 * The ONE place BullMQ queues and workers are created (no per-feature Queue/Worker copies):
 *  - uniform retry/backoff/retention defaults
 *  - uniform logging + Prometheus metrics (queue depth, job duration, failures)
 *  - graceful shutdown: workers finish active jobs, then queues/connections close
 * Persistence note: jobs live in Redis. The compose Redis runs with `appendonly yes`; without AOF/RDB a Redis
 * restart would lose queued jobs.
 */
@Injectable()
export class JobQueues implements OnModuleInit, OnModuleDestroy {
  private readonly queues = new Map<string, Queue<any>>();
  private readonly workers: Worker[] = [];
  private metricsTimer?: NodeJS.Timeout;

  constructor(private readonly logger: PinoLoggerService, private readonly metrics: MetricsService) {}

  private connection() {
    const auth = env.redisPassword ? { ...(env.redisUsername ? { username: env.redisUsername } : {}), password: env.redisPassword } : {};
    return { host: env.redisHost, port: env.redisPort, ...auth };
  }

  onModuleInit() {
    this.metricsTimer = setInterval(() => void this.collectMetrics(), 15_000);
    this.metricsTimer.unref?.();
  }

  queue<N extends QueueName>(name: N): Queue<JobDataMap[N]> {
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, {
        connection: this.connection(),
        defaultJobOptions: {
          attempts: 3,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 100, // kept briefly so a REDELIVERED event with the same jobId is still recognised as a duplicate
          removeOnFail: 500, // failed jobs stay inspectable (Bull Board) and replayable
        },
      });
      q.on('error', (err) => this.logger.error(`queue ${name} error: ${err.message}`, undefined, 'JobQueues'));
      this.queues.set(name, q);
    }
    return q as Queue<JobDataMap[N]>;
  }

  /**
   * Idempotent enqueue. `jobId` MUST be deterministic (derived from the business key / event) — BullMQ ignores an
   * add() whose id already exists, which turns at-least-once event delivery into exactly-one job.
   * Throws if Redis is unreachable so the CALLER (an event consumer) fails and the event is retried, not lost.
   */
  async enqueue<N extends QueueName>(name: N, jobName: string, data: JobDataMap[N], opts: { jobId: string; delayMs?: number; priority?: number }): Promise<Job<JobDataMap[N]>> {
    const job = await (this.queue(name) as Queue<any>).add(jobName, data, { jobId: opts.jobId, delay: opts.delayMs, priority: opts.priority });
    this.logger.log(`enqueued ${name}/${jobName} id=${opts.jobId}`, 'JobQueues');
    return job;
  }

  registerWorker<N extends QueueName>(name: N, processor: (job: Job<JobDataMap[N]>) => Promise<unknown>, concurrency = env.bullmqConcurrency): Worker<JobDataMap[N]> | undefined {
    if (!env.workersEnabled) {
      this.logger.warn(`BULLMQ_WORKERS_ENABLED=false — not consuming ${name} on this instance`, 'JobQueues');
      return undefined;
    }
    const worker = new Worker<JobDataMap[N]>(name, processor as any, { connection: this.connection(), concurrency });
    worker.on('completed', (job) => {
      this.metrics.bullmqJobDurationMs.observe({ queue: name, status: 'completed' }, (job.finishedOn ?? Date.now()) - (job.processedOn ?? Date.now()));
      this.logger.log(`job ${name}/${job.id} completed`, 'JobQueues');
    });
    worker.on('failed', (job, err) => {
      const final = !!job && job.attemptsMade >= (job.opts.attempts ?? 1);
      this.metrics.bullmqJobFailuresTotal.inc({ queue: name, final: String(final) });
      if (job?.processedOn) this.metrics.bullmqJobDurationMs.observe({ queue: name, status: 'failed' }, Date.now() - job.processedOn);
      this.logger.error(`job ${name}/${job?.id} failed (attempt ${job?.attemptsMade}/${job?.opts.attempts})${final ? ' — giving up' : ''}: ${err.message}`, err.stack, 'JobQueues');
    });
    worker.on('error', (err) => this.logger.error(`worker ${name} error: ${err.message}`, undefined, 'JobQueues'));
    this.workers.push(worker);
    return worker;
  }

  async collectMetrics() {
    for (const [name, q] of this.queues) {
      try {
        const counts = await q.getJobCounts(...STATES);
        for (const state of STATES) this.metrics.bullmqJobs.set({ queue: name, state }, counts[state] ?? 0);
      } catch {
        /* Redis down — the gauge simply stops updating */
      }
    }
  }

  async onModuleDestroy() {
    if (this.metricsTimer) clearInterval(this.metricsTimer);
    await Promise.all(this.workers.map((w) => w.close())); // waits for active jobs
    await Promise.all([...this.queues.values()].map((q) => q.close()));
  }
}
