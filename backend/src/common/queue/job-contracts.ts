/**
 * BullMQ job contracts — queue names, payload types and deterministic job ids in ONE place.
 *
 * BullMQ is for LOCAL background work (retries, backoff, concurrency, scheduling). It is NOT a second event
 * bus: cross-module facts travel as Dapr events (Kafka / Redis Streams). The two meet at one deliberate hand-off:
 * a consumer of an event enqueues a job with a DETERMINISTIC id derived from the event, which makes the hand-off
 * idempotent (redelivered event → same id → BullMQ ignores the duplicate).
 */
export const QUEUES = {
  CERTIFICATE: 'certificate-generation',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

export interface CertificateJobData {
  enrollmentId: string;
  userId: string;
  courseId: string;
  /** id of the event that caused the job (traceability: event → job) */
  causationId?: string;
  correlationId?: string;
}

export interface JobDataMap {
  'certificate-generation': CertificateJobData;
}

/** BullMQ forbids ':' in custom job ids. */
export const jobIds = {
  certificate: (enrollmentId: string) => `certificate-${enrollmentId}`,
};
