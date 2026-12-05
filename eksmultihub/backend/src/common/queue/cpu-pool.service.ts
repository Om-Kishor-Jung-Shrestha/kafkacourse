import { Injectable, OnModuleDestroy } from '@nestjs/common';
import * as path from 'path';
import { env } from '../../config/env';
import { MetricsService } from '../../metrics/metrics.service';
import { RunOptions, WorkerPool } from './worker-pool';
import { TaskMap } from './cpu-tasks';

/** Application-wide CPU pool (one per process). Type-safe wrapper over the generic WorkerPool. */
@Injectable()
export class CpuPool implements OnModuleDestroy {
  private readonly pool: WorkerPool;

  constructor(metrics: MetricsService) {
    const ext = __filename.endsWith('.ts') ? 'ts' : 'js';
    this.pool = new WorkerPool({
      workerFile: path.join(__dirname, `cpu-worker.${ext}`),
      size: Math.max(1, env.workerPoolSize),
      taskTimeoutMs: env.workerTaskTimeoutMs,
      maxQueue: env.workerMaxQueue,
      resourceLimits: { maxOldGenerationSizeMb: env.workerMaxOldGenMb },
      onMetric: (m) => {
        metrics.workerPoolSize.set(m.size);
        metrics.workerPoolBusy.set(m.busy);
        metrics.workerPoolQueued.set(m.queued);
      },
      onTaskFinished: (task, ms, outcome) => {
        if (outcome === 'ok') metrics.workerTaskDurationMs.observe({ task }, ms);
        else metrics.workerTaskFailuresTotal.inc({ task, reason: outcome });
      },
    });
  }

  async run<K extends keyof TaskMap>(task: K, input: TaskMap[K]['input'], opts?: RunOptions): Promise<TaskMap[K]['output']> {
    return this.pool.run<TaskMap[K]['output']>(task, input, opts);
  }

  stats() {
    return this.pool.stats();
  }

  async onModuleDestroy() {
    await this.pool.shutdown(10_000);
  }
}
