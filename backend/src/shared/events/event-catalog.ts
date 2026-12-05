import { EventEnvelope, Transport } from './event-envelope';

/** Tiny schema DSL: s=string n=number b=boolean; trailing "?" = optional. Unknown fields are allowed (tolerant reader). */
type Field = 's' | 'n' | 'b' | 's?' | 'n?' | 'b?';
export type PayloadSchema = Record<string, Field>;

export interface EventDefinition {
  /** Event name (also the v1 topic/stream name). */
  name: string;
  version: number;
  /** Module that owns the business fact. */
  owner: string;
  /** Module whose code writes the outbox row. */
  publisher: string;
  /**
   * Where it is delivered. Exactly ONE transport by default (Kafka = durable backbone, Redis Streams =
   * immediate updates). More than one is an explicit, reviewed choice: the outbox then tracks delivery
   * per transport and consumers dedupe on the event id.
   */
  transports: Transport[];
  /** In-process consumers (Inbox consumer names) that subscribe to the event. */
  consumers: string[];
  durability: 'durable-replayable' | 'ephemeral-low-latency';
  ordering: 'per-aggregate' | 'none';
  /** How failures are recovered. */
  recovery: string;
  schema: PayloadSchema;
}

const KAFKA_RECOVERY = 'Outbox retry w/ backoff → Dapr retry (resiliency policy) → dlq.<topic>; replayable from Kafka offsets';
const REDIS_RECOVERY = 'Outbox retry w/ backoff → Redis consumer group re-delivers pending entries → dlq.<topic>';

function kafka(name: string, owner: string, schema: PayloadSchema, consumers: string[] = [], publisher = owner): EventDefinition {
  return { name, version: 1, owner, publisher, transports: ['kafka'], consumers, durability: 'durable-replayable', ordering: 'per-aggregate', recovery: KAFKA_RECOVERY, schema };
}
function redis(name: string, owner: string, schema: PayloadSchema, consumers: string[] = [], publisher = owner): EventDefinition {
  return { name, version: 1, owner, publisher, transports: ['redis'], consumers, durability: 'ephemeral-low-latency', ordering: 'none', recovery: REDIS_RECOVERY, schema };
}

// Consumer names are the Inbox idempotency scopes — keep them stable.
export const CONSUMERS = {
  catalog: 'course-catalog-projector',
  notifications: 'notification-inbox-projector',
  learning: 'learning-snapshot-projector',
  certificate: 'certificate-job-enqueuer',
  fileCleanup: 'file-cleanup-consumer',
  storageConfig: 'storage-config-consumer',
  adminAlerts: 'admin-alerts-consumer',
  welcome: 'welcome-consumer',
} as const;

/** THE source of truth for event → transport routing, ownership and payload schema. */
export const EVENT_CATALOG: EventDefinition[] = [
  // ── auth ──
  kafka('user.registered', 'auth', { userId: 's', email: 's', firstName: 's?', via: 's?' }, [CONSUMERS.welcome]),
  kafka('user.promoted', 'auth', { userId: 's' }),
  kafka('user.google.linked', 'auth', { userId: 's', email: 's', googleEmail: 's?' }, [CONSUMERS.notifications]),
  kafka('user.google.unlinked', 'auth', { userId: 's', email: 's' }, [CONSUMERS.notifications]),
  redis('user.login', 'auth', { userId: 's', ip: 's' }),
  // ── course ──
  kafka('course.created', 'course', { courseId: 's', creatorId: 's', title: 's', slug: 's' }, [CONSUMERS.catalog]),
  kafka('course.pending_review', 'course', { courseId: 's' }, [CONSUMERS.adminAlerts]),
  kafka('course.published', 'course', { courseId: 's', creatorId: 's', creatorEmail: 's', title: 's' }, [CONSUMERS.catalog, CONSUMERS.notifications]),
  kafka('course.rejected', 'course', { courseId: 's', reason: 's?' }, [CONSUMERS.notifications]),
  kafka('course.updated', 'course', { courseId: 's' }, [CONSUMERS.catalog]),
  kafka('course.archived', 'course', { courseId: 's' }, [CONSUMERS.catalog]),
  kafka('review.created', 'review', { reviewId: 's', courseId: 's', rating: 'n' }, [CONSUMERS.catalog, CONSUMERS.notifications]),
  kafka('review.updated', 'review', { reviewId: 's', courseId: 's', rating: 'n' }, [CONSUMERS.catalog]),
  kafka('review.deleted', 'review', { reviewId: 's', courseId: 's' }, [CONSUMERS.catalog]),
  // ── enrollment ──
  kafka('enrollment.created', 'enrollment', { userId: 's', courseId: 's' }, [CONSUMERS.catalog, CONSUMERS.notifications, CONSUMERS.learning], 'enrollment|payment'),
  kafka('enrollment.completed', 'enrollment', { enrollmentId: 's', userId: 's', courseId: 's', progress: 'n' }, [CONSUMERS.learning, CONSUMERS.certificate]),
  redis('progress.updated', 'enrollment', { enrollmentId: 's', userId: 's', courseId: 's', progress: 'n' }),
  // ── payment / payout ──
  kafka('payment.checkout.created', 'payment', { userId: 's', orderId: 's', sessionId: 's', amountCents: 'n' }),
  kafka('payment.completed', 'payment', { paymentId: 's', orderId: 's?', userId: 's', courseId: 's', amountCents: 'n' }, [CONSUMERS.notifications, CONSUMERS.learning]),
  kafka('payment.refunded', 'payment', { paymentId: 's', userId: 's', courseId: 's', amountCents: 'n' }, [CONSUMERS.notifications]),
  kafka('payout.requested', 'payout', { payoutId: 's', creatorId: 's', amountCents: 'n' }, [CONSUMERS.notifications]),
  kafka('payout.processed', 'payout', { payoutId: 's', creatorId: 's', status: 's', amountCents: 'n' }, [CONSUMERS.notifications]),
  // ── files & storage ──
  kafka('file.uploaded', 'storage', { assetId: 's', category: 's', purpose: 's', provider: 's', sizeBytes: 'n', ownerId: 's?' }),
  kafka('file.deletion.requested', 'storage', { assetId: 's', provider: 's', fileKey: 's', mimeType: 's?' }, [CONSUMERS.fileCleanup]),
  kafka('file.deleted', 'storage', { assetId: 's', provider: 's' }),
  kafka('storage.provider.changed', 'storage', { previous: 's', current: 's', changedBy: 's' }, [CONSUMERS.storageConfig]),
  // ── immediate (Redis Streams) UI/notification updates ──
  redis('certificate.issued', 'enrollment', { enrollmentId: 's', userId: 's', courseId: 's', certificateCode: 's' }, [CONSUMERS.notifications], 'jobs'),
  redis('notification.created', 'notification', { notificationId: 's', userId: 's' }),
  redis('cache.invalidate', 'platform', { key: 's' }),
];

// Linear scan on purpose: ~20 entries, and it keeps the catalog the single mutable-at-startup source of truth.
export const getDefinition = (name: string): EventDefinition | undefined => EVENT_CATALOG.find((d) => d.name === name);

/** v1 keeps the bare name (backwards compatible); v2+ get a ".v<n>" suffix so versions can run side by side. */
export const topicFor = (name: string, version = 1): string => (version <= 1 ? name : `${name}.v${version}`);

/** Dead-letter topic for a given event topic. */
export const dlqTopicFor = (topic: string): string => `dlq.${topic}`;

export function transportsFor(topic: string, legacyComponent?: string): Transport[] {
  const def = getDefinition(topic);
  if (def) return def.transports;
  return [legacyComponent === 'immediate' ? 'redis' : 'kafka'];
}

export function validatePayload(name: string, payload: unknown): string[] {
  const def = getDefinition(name);
  if (!def) return [`unknown event "${name}" (not in the event catalog)`];
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return ['payload must be an object'];
  const errors: string[] = [];
  const obj = payload as Record<string, unknown>;
  for (const [key, spec] of Object.entries(def.schema)) {
    const optional = spec.endsWith('?');
    const type = spec[0] === 's' ? 'string' : spec[0] === 'n' ? 'number' : 'boolean';
    const value = obj[key];
    if (value === undefined || value === null) {
      if (!optional) errors.push(`missing required field "${key}"`);
    } else if (typeof value !== type) {
      errors.push(`field "${key}" must be a ${type}`);
    }
  }
  return errors;
}

export function assertEnvelope(e: Partial<EventEnvelope>): string[] {
  const errors: string[] = [];
  for (const k of ['id', 'type', 'topic', 'occurredAt', 'correlationId', 'producer'] as const) {
    if (typeof e[k] !== 'string' || !e[k]) errors.push(`envelope.${k} is required`);
  }
  if (!Number.isInteger(e.version) || (e.version as number) < 1) errors.push('envelope.version must be a positive integer');
  if (!e.aggregate || typeof e.aggregate.id !== 'string') errors.push('envelope.aggregate is required');
  return errors;
}
