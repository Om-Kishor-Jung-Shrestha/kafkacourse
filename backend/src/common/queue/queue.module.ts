import { Global, Module, OnModuleInit } from '@nestjs/common';
import { EventBusService } from '../events/event-bus.service';
import { CONSUMERS } from '../../shared/events';
import { JobQueues } from './job-queues.service';
import { CpuPool } from './cpu-pool.service';
import { CertificateProcessor } from './certificate.processor';
import { QUEUES, jobIds } from './job-contracts';

/**
 * BullMQ (local background jobs) + the worker-thread CPU pool.
 *
 * Division of labour:
 *   Dapr events (Kafka / Redis Streams)  → cross-module facts, replay, fan-out
 *   BullMQ                                → retries/backoff/concurrency for local work triggered BY an event
 *   Worker threads                        → CPU-bound steps inside those jobs (PDF rendering)
 */
@Global()
@Module({
  providers: [JobQueues, CpuPool, CertificateProcessor],
  exports: [JobQueues, CpuPool],
})
export class QueueModule implements OnModuleInit {
  constructor(private readonly bus: EventBusService, private readonly queues: JobQueues) {}

  onModuleInit() {
    // The deliberate event → job hand-off. The consumer runs inside the Inbox, and `enqueue` throws if Redis is
    // unreachable, so the event is NOT acknowledged and the transport redelivers it — never lost. A redelivered
    // event produces the same jobId, which BullMQ de-duplicates.
    this.bus.subscribe(
      'enrollment.completed',
      async (event) => {
        await this.queues.enqueue(
          QUEUES.CERTIFICATE,
          'generate',
          {
            enrollmentId: event.payload.enrollmentId as string,
            userId: event.payload.userId as string,
            courseId: event.payload.courseId as string,
            causationId: event.id,
            correlationId: event.correlationId,
          },
          { jobId: jobIds.certificate(event.payload.enrollmentId as string) },
        );
      },
      { consumer: CONSUMERS.certificate },
    );
  }
}
