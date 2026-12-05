import { Injectable } from '@nestjs/common';
import * as client from 'prom-client';
import { monitorEventLoopDelay } from 'perf_hooks';

// Blueprint §7.5 — Prometheus metrics. One shared Registry, instrumented
// from a handful of cross-cutting call sites (HTTP middleware, outbox
// relay, Dapr publish, recommender) rather than every single handler, to
// keep this tractable while still covering the metric families the
// blueprint calls out by name.
@Injectable()
export class MetricsService {
  readonly registry = new client.Registry();

  readonly httpRequestsTotal = new client.Counter({
    name: 'multihub_http_requests_total',
    help: 'Total HTTP requests',
    labelNames: ['method', 'route', 'status_code'] as const,
    registers: [this.registry],
  });

  readonly httpRequestDurationMs = new client.Histogram({
    name: 'multihub_http_request_duration_ms',
    help: 'HTTP request duration in ms',
    labelNames: ['method', 'route', 'status_code'] as const,
    buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],
    registers: [this.registry],
  });

  readonly outboxEventsPublishedTotal = new client.Counter({
    name: 'multihub_outbox_events_published_total',
    help: 'Total OutboxEvent rows successfully published',
    labelNames: ['aggregate_type', 'topic'] as const,
    registers: [this.registry],
  });

  readonly daprPublishDurationMs = new client.Histogram({
    name: 'multihub_dapr_publish_duration_ms',
    help: 'Duration of Dapr pubsub.publish() calls in ms',
    labelNames: ['topic', 'component'] as const,
    buckets: [1, 5, 10, 25, 50, 100, 250, 500, 1000],
    registers: [this.registry],
  });

  readonly recommendationComputeDurationMs = new client.Histogram({
    name: 'multihub_recommendation_compute_duration_ms',
    help: 'Duration of hybrid recommendation computation in ms',
    labelNames: ['type'] as const,
    buckets: [5, 10, 25, 50, 100, 250, 500, 1000, 2500],
    registers: [this.registry],
  });

  readonly emailsSentTotal = new client.Counter({
    name: 'multihub_emails_sent_total',
    help: 'Total emails sent (or attempted) via MailHog',
    labelNames: ['template'] as const,
    registers: [this.registry],
  });

  // ── event architecture (outbox / inbox / transports / DLQ) ──
  readonly outboxPublishFailuresTotal = new client.Counter({
    name: 'multihub_outbox_publish_failures_total',
    help: 'Outbox publish attempts that failed, per transport',
    labelNames: ['topic', 'transport'] as const,
    registers: [this.registry],
  });
  readonly outboxDeadLetteredTotal = new client.Counter({
    name: 'multihub_outbox_dead_lettered_total',
    help: 'Outbox rows moved to the dead letter table (retries exhausted or contract violation)',
    labelNames: ['topic', 'reason'] as const,
    registers: [this.registry],
  });
  readonly outboxPending = new client.Gauge({
    name: 'multihub_outbox_pending',
    help: 'Outbox rows not yet fully published',
    registers: [this.registry],
  });
  readonly outboxOldestPendingSeconds = new client.Gauge({
    name: 'multihub_outbox_oldest_pending_seconds',
    help: 'Age of the oldest unpublished outbox row',
    registers: [this.registry],
  });
  readonly eventDeliveriesTotal = new client.Counter({
    name: 'multihub_event_deliveries_total',
    help: 'Events received from a transport and processed by consumers',
    labelNames: ['topic', 'transport', 'status'] as const,
    registers: [this.registry],
  });
  readonly inboxEventsTotal = new client.Counter({
    name: 'multihub_inbox_events_total',
    help: 'Inbox outcomes per consumer: processed | duplicate | failed | busy',
    labelNames: ['consumer', 'result'] as const,
    registers: [this.registry],
  });
  readonly deadLetterEventsTotal = new client.Counter({
    name: 'multihub_dead_letter_events_total',
    help: 'Messages received on a dlq.* topic',
    labelNames: ['topic'] as const,
    registers: [this.registry],
  });

  // ── BullMQ + worker threads ──
  readonly bullmqJobs = new client.Gauge({
    name: 'multihub_bullmq_jobs',
    help: 'BullMQ job counts by queue and state',
    labelNames: ['queue', 'state'] as const,
    registers: [this.registry],
  });
  readonly bullmqJobDurationMs = new client.Histogram({
    name: 'multihub_bullmq_job_duration_ms',
    help: 'BullMQ job processing duration',
    labelNames: ['queue', 'status'] as const,
    buckets: [10, 50, 100, 250, 500, 1000, 2500, 5000, 15000, 60000],
    registers: [this.registry],
  });
  readonly bullmqJobFailuresTotal = new client.Counter({
    name: 'multihub_bullmq_job_failures_total',
    help: 'BullMQ job attempts that failed',
    labelNames: ['queue', 'final'] as const,
    registers: [this.registry],
  });
  readonly workerPoolSize = new client.Gauge({ name: 'multihub_worker_pool_size', help: 'Worker threads alive', registers: [this.registry] });
  readonly workerPoolBusy = new client.Gauge({ name: 'multihub_worker_pool_busy', help: 'Worker threads currently running a task', registers: [this.registry] });
  readonly workerPoolQueued = new client.Gauge({ name: 'multihub_worker_pool_queued', help: 'Tasks waiting for a free worker thread', registers: [this.registry] });
  readonly workerTaskDurationMs = new client.Histogram({
    name: 'multihub_worker_task_duration_ms',
    help: 'CPU task duration inside a worker thread',
    labelNames: ['task'] as const,
    buckets: [5, 25, 100, 250, 1000, 2500, 10000, 30000, 60000],
    registers: [this.registry],
  });
  readonly workerTaskFailuresTotal = new client.Counter({
    name: 'multihub_worker_task_failures_total',
    help: 'Worker thread task failures: error | timeout | crash | cancelled',
    labelNames: ['task', 'reason'] as const,
    registers: [this.registry],
  });
  readonly eventLoopLagMs = new client.Gauge({ name: 'multihub_event_loop_lag_p99_ms', help: 'Main-thread event loop delay (p99, last interval)', registers: [this.registry] });

  private readonly loopMonitor = monitorEventLoopDelay({ resolution: 20 });

  constructor() {
    this.loopMonitor.enable();
    setInterval(() => {
      this.eventLoopLagMs.set(this.loopMonitor.percentile(99) / 1e6);
      this.loopMonitor.reset();
    }, 5000).unref();
    client.collectDefaultMetrics({ register: this.registry, prefix: 'multihub_process_' });
  }
}
