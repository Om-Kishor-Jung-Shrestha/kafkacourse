/**
 * Shared, versioned event contract. Deliberately free of any NestJS / Prisma / module imports so that
 * every module (and, later, other deployables) can depend on it without depending on each other.
 *
 * COMPATIBILITY RULES (also documented in docs/EVENT_ARCHITECTURE.md)
 *  - Within a version only ADDITIVE, OPTIONAL payload changes are allowed (new optional field).
 *  - Renaming/removing/retyping a field, or changing its meaning, is BREAKING: bump `version`.
 *    The new version is published to the topic `<name>.v<version>` (v1 keeps the bare topic name),
 *    both versions are published during migration, and consumers declare the versions they accept.
 *  - Consumers must ignore unknown fields (tolerant reader).
 */
export interface EventEnvelope<TPayload = Record<string, unknown>> {
  /** Globally unique event id — the idempotency key used by every consumer's Inbox. */
  id: string;
  /** Business event name, e.g. "payment.completed". */
  type: string;
  /** Payload schema version (integer, starts at 1). */
  version: number;
  /** Transport topic / stream name (derived from type + version, see `topicFor`). */
  topic: string;
  /** ISO-8601 time the business fact happened (outbox row creation time). */
  occurredAt: string;
  /** Identifies the whole business flow (e.g. checkout -> payment -> enrollment -> certificate). */
  correlationId: string;
  /** Id of the event/command that directly caused this one (null for flow roots). */
  causationId: string | null;
  /** Module that owns/publishes the event. */
  producer: string;
  aggregate: { type: string; id: string };
  payload: TPayload;
}

export type Transport = 'kafka' | 'redis';
