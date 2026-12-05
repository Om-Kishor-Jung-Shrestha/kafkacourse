# Event-driven architecture — audit, design, operations

Scope: the NestJS modular monolith in `backend/`, Dapr sidecar (`multihub-backend`), Kafka, Redis, BullMQ, worker threads.
The per-event routing table is generated in [EVENT_CATALOG.md](./EVENT_CATALOG.md).

## 1. Audit of what existed (before this change)

| Area | Found | Verdict |
| --- | --- | --- |
| Transports | Two Dapr pub/sub components: `pubsub.durable` (Kafka) and `pubsub.immediate` (Redis Streams); a routing table picked one per event | **Good — kept.** Now derived from the catalog (single source of truth) |
| Dapr access | Hand-written `fetch()` calls to the sidecar HTTP API; `/dapr/subscribe` hand-rolled in a Nest controller | Replaced by the official `@dapr/dapr` SDK (`DaprClient`, `DaprServer`) |
| Event contracts | `payload: Record<string, any>`, shapes defined ad hoc at each publisher, no version, no correlation/causation ids, no schema validation | Added shared versioned envelope + typed catalog + payload validation |
| Outbox | Row written in the business transaction ✔. Relay: `setInterval` poll, **no row claiming** (overlapping ticks / 2 instances double-publish), single `published` flag, unbounded retries, no backoff, no dead-lettering | Rewritten: lease-based claim (`FOR UPDATE SKIP LOCKED`), per-transport tracking, exponential backoff, dead-letter after N attempts, graceful shutdown, retention purge |
| **Publish failure handling** | On a Dapr error the event was **delivered in-process and the row marked published** → every other consumer silently lost it | Fixed: failure leaves the row pending and retries |
| **Subscription acks** | `/dapr/subscribe` handler returned success even when a handler threw → failed events were acknowledged and **lost** | Fixed: callback returns `SUCCESS` / `RETRY` / `DROP` explicitly |
| Inbox / idempotency | None. Kafka/Redis are at-least-once, so redelivery re-ran projectors (e.g. duplicate notifications) | Added Inbox (unique `eventId+consumer`) with leases |
| Dead letters | None | `dlq.<topic>` per event + `DeadLetterEvent` table + metric |
| BullMQ | One queue (certificates) with a stub worker; non-deterministic job ids | Generic `JobQueues` (uniform defaults, metrics, graceful close); deterministic job ids; real certificate processor |
| Worker threads | None | Fixed-size `WorkerPool` (timeouts, crash recovery, cancellation, back-pressure) |
| Dashboards | Kafka UI, Grafana overview | Added RedisInsight, Bull Board, Dapr Dashboard, Kafka/Redis exporters, "Events & Jobs" Grafana board |
| Pre-existing bug found | `course.published/rejected` notifications were never created (they read `payload.userId`, but course events carry `creatorId`) | Fixed |

## 2. Responsibilities (no overlap)

| Concern | Technology | Why |
| --- | --- | --- |
| Cross-module business facts, replay, audit, projections | **Kafka** via Dapr (`pubsub.durable`) | Durable, replayable, ordered per partition key |
| Low-latency, disposable updates (UI progress, login, cache hints, "certificate ready") | **Redis Streams** via Dapr (`pubsub.immediate`) | Cheap, fast, capped length |
| Local background work with retries/backoff/concurrency, triggered by an event | **BullMQ** | Job semantics (delay, retry, priority) — *not* a second event bus |
| CPU-bound steps inside a job (PDF rendering) | **Worker threads** | Keep the HTTP/event loop responsive |
| Reliable hand-off DB → broker | **Transactional outbox** | No dual-write |
| Idempotent consumption | **Inbox** | At-least-once → effectively-once processing |

**Each event goes to exactly one transport.** Dual publication is supported by the relay (per-transport tracking, same event id so consumers dedupe) but is an explicit, reviewed catalog decision — a test fails if any event declares more than one.

## 3. Flow

```mermaid
flowchart LR
  A[Business tx] -->|same DB tx| O[(OutboxEvent)]
  O -->|claim: SKIP LOCKED lease| R[Outbox relay]
  R -->|validate vs catalog| R
  R -->|DaprClient.publish| K[(Kafka)]
  R -->|DaprClient.publish| S[(Redis Streams)]
  K --> D[Dapr sidecar] --> SDK[DaprServer callback]
  S --> D
  SDK -->|per consumer| I[(InboxEvent)]
  I --> H[Handler: projector / enqueue job]
  H -->|deterministic jobId| Q[(BullMQ)]
  Q --> P[Processor] -->|CPU| W[Worker thread pool]
  P -->|tx: data + outbox| O
  SDK -.RETRY.-> D
  D -.exhausted.-> DLQ[dlq.topic] --> DL[(DeadLetterEvent)]
```

### Delivery guarantees (what is and is not promised)
* **At-least-once delivery** end to end (outbox → broker → consumer). Never "exactly-once delivery".
* **Effectively-once processing per consumer** — the Inbox skips a duplicate; a crash between a handler's side effect and the `PROCESSED` mark causes a re-run, so handlers must be idempotent (projectors upsert; notifications use a deterministic id; the job hand-off uses a deterministic job id).
* **Ordering**: Kafka partitions by aggregate id (`partitionKey` metadata), so one aggregate's events stay ordered *if published in order*. The relay restores creation order inside each claimed batch; with several relay instances ordering across batches is best-effort — consumers here rebuild read models from DB state rather than applying deltas, so they tolerate this. Redis Streams: no ordering promise.
* **Failure model**: broker down → rows stay pending, retried with backoff (1 s, 2 s, 4 s … ≤ 5 min), dead-lettered after `OUTBOX_MAX_ATTEMPTS` (8). Consumer fails → callback answers `RETRY` → Dapr retries per `infra/dapr/components/resiliency.yaml` (exponential, 6×) → `dlq.<topic>` → `DeadLetterEvent`. Malformed envelope → `DROP` straight to the DLQ.

## 4. Contracts and evolution

`backend/src/shared/events/` has no Nest/Prisma imports. `EventEnvelope`: `id`, `type`, `version`, `topic`, `occurredAt`, `correlationId`, `causationId`, `producer`, `aggregate{type,id}`, `payload`.

* Within a version: only additive, optional fields; consumers ignore unknown fields.
* Breaking change ⇒ new version published to `<name>.v2` (v1 keeps the bare topic); publish both during migration; consumers state which versions they accept (a consumer receiving a *newer* version than it supports answers `RETRY`, so a rolling deploy catches up).
* The outbox relay validates every payload against its catalog schema; a violating row is dead-lettered immediately (it can never succeed).
* Tests keep the code honest: every `topic:` literal written anywhere in `src/` must exist in the catalog; declared consumers must equal actual `bus.subscribe` calls.
* **Not done**: correlation/causation ids are filled by the relay (`correlationId = event id` for flow roots) and by the certificate flow; propagating a request-scoped correlation id from HTTP into every outbox write would need `AsyncLocalStorage` wiring in each producer — left as a follow-up.

## 5. Why the Dapr SDK is used this way

* **Publish**: `DaprClient.pubsub.publish(component, topic, envelope, { metadata: { partitionKey, 'cloudevent.id' } })`.
* **Subscribe**: `DaprServer.pubsub.subscribeWithOptions(..., { callback, deadLetterTopic })` on its own port (`DAPR_APP_PORT=3002`; the sidecar's `-app-port` points there). The SDK's callback return value is the acknowledgement contract. Its `deadLetterCallback` option only adds a route to the *same* subscription and does not consume the DLQ topic, so the DLQ topic is subscribed explicitly.
* **Limits to know**: in a modular monolith all modules share one Dapr app-id ⇒ **one Kafka consumer group** (`multihub-backend-group`). Per-module independence is provided *inside* the app (per-consumer Inbox scope, per-consumer retry), not by separate Kafka groups. A new deployable (its own app-id) would get its own group. The SDK's HTTP client cannot use streaming subscriptions (gRPC only), which is why the callback-style `DaprServer` is used.

## 6. BullMQ & worker threads

* One factory (`JobQueues`) owns every Queue/Worker: retries (3× exponential), `removeOnComplete: 100`, `removeOnFail: 500`, metrics, graceful close. **Redis must persist** — the compose Redis runs `appendonly yes`; without AOF/RDB a restart loses queued jobs.
* **Event → job hand-off**: consumer `certificate-job-enqueuer` calls `enqueue(...)` with `jobId = certificate-<enrollmentId>`. If Redis is unreachable `enqueue` throws → the event is *not* acked → redelivered. A duplicate event produces the same job id (ignored). The processor is also idempotent (`certificateIssuedAt` guard) because BullMQ forgets completed ids after retention.
* **CPU work**: `CpuPool` (size `WORKER_POOL_SIZE`, queue bound `WORKER_MAX_QUEUE`, per-task timeout, `resourceLimits`). Threads are long-lived and reused. A task that times out, is cancelled (AbortSignal) or crashes its thread has the thread terminated and replaced. `shutdown()` stops intake, lets running tasks finish, then terminates.
* Certificate flow: `enrollment.completed` (Kafka) → Inbox → job → I/O on main thread, **PDF render in a worker thread** → store (Local/S3 only; Cloudinary cannot hold PDFs) → one DB tx {enrollment fields + `certificate.issued` outbox row (Redis Streams)} → email → notification consumer. PDF limitation: Latin-1 text only (no Devanagari); swap in PDFKit + an embedded font for full Unicode.

## 7. Dashboards (all bound to 127.0.0.1)

| Tool | URL | Shows |
| --- | --- | --- |
| Kafka UI | http://localhost:8090 | topics, messages, consumer groups, `dlq.*` |
| RedisInsight | http://localhost:5540 | Redis keys, Streams, consumer groups, pending entries (add DB `redis:6379`) |
| Bull Board | http://localhost:3050 | BullMQ queues/jobs/retries/failed |
| Dapr Dashboard | http://localhost:8081 | sidecar, components, configuration |
| Grafana → *MultiHub Events & Jobs* | http://localhost:3300 | outbox backlog/age, failures, DLQ, inbox duplicates, Kafka lag, Redis stream pending, BullMQ, worker pool, event-loop lag |

These are development tools: do not publish them on a public interface or run them unauthenticated in production.

## 8. Tests (`npm run test:events`, needs Redis on `TEST_REDIS_PORT`, default 6390)

Contracts (catalog completeness/validation/versioning) · Inbox (dedupe, failure retry, lease, takeover) · EventBus (per-consumer retry, duplicate, dual transport) · Outbox relay (publish, backoff, recovery, dead-letter, contract violation, **dual-transport partial failure**, overlapping ticks, two instances) · Worker pool (concurrency, **non-blocking main loop**, back-pressure, throw/timeout/crash/cancel, graceful shutdown) · BullMQ against real Redis (deterministic id dedupe, retry/backoff, final failure, graceful shutdown, hand-off failure when Redis is down) · PDF structure · full in-process flow outbox→relay→bus→Inbox→BullMQ→worker thread→processor→outbox→consumer, including duplicate suppression.

**Not covered here (no broker in the test environment):** real Kafka/Redis Streams/Dapr sidecar behaviour — redelivery timing, DLQ forwarding, partition ordering, consumer-lag exporters. The relay's SQL was verified separately on PostgreSQL 16 (disjoint leased batches, non-blocking under concurrent sessions). Run the compose stack and use the dashboards above to verify the transport layer.

## 9. Operations cheat-sheet

* Pending/dead-lettered rows: `SELECT topic, count(*) FROM "OutboxEvent" WHERE published=false GROUP BY 1;` / `SELECT * FROM "DeadLetterEvent" ORDER BY "createdAt" DESC;`
* Replay a dead-lettered outbox row: clear `deadLetteredAt`, `retryCount`, `nextAttemptAt`, `lockedUntil` on the `OutboxEvent`.
* Inbox rows are purged after `INBOX_RETENTION_DAYS` (30); outbox published rows after `OUTBOX_RETENTION_DAYS` (7).
* Tunables: `OUTBOX_POLL_INTERVAL_MS`, `OUTBOX_BATCH_SIZE`, `OUTBOX_MAX_ATTEMPTS`, `OUTBOX_LEASE_MS`, `INBOX_LEASE_MS`, `DAPR_APP_PORT`, `WORKER_POOL_SIZE`, `WORKER_TASK_TIMEOUT_MS`, `WORKER_MAX_QUEUE`, `BULLMQ_CONCURRENCY`, `BULLMQ_WORKERS_ENABLED` (set `false` on API-only instances).

## 10. "Everything event-driven" — coverage after the storage / studio / account work

Rule applied: **a state change that other parts of the system must react to is recorded in the business transaction as an outbox event; reactions are consumers** (Inbox-protected, retried, dead-lettered). Request/response work that has no cross-module reaction stays synchronous.

| Flow | Event(s) | Consumer(s) / reaction |
| --- | --- | --- |
| File uploaded (avatar, thumbnail, video, resource, certificate) | `file.uploaded` (in the same tx as the `FileAsset` row) | audit/replay stream |
| **File deletion** (replace, delete lesson/section/resource, remove video) | `file.deletion.requested` (same tx as removing the reference) | `file-cleanup-consumer` deletes from the file's own provider, marks `DELETED`, emits `file.deleted`; provider outage ⇒ retry ⇒ DLQ (previously a blocking, best-effort call inside the HTTP request) |
| Storage provider switched | `storage.provider.changed` | `storage-config-consumer` invalidates the provider cache on every instance + notifies admins |
| Course submitted for review | `course.pending_review` | `admin-alerts-consumer` notifies all admins |
| Course created/edited/archived | `course.created/updated/archived` | catalog projector refreshes the read model |
| Google connected / disconnected | `user.google.linked` / `user.google.unlinked` | security notifications |
| User registered (email or Google) | `user.registered` | `welcome-consumer`: welcome email + notification (previously an inline call inside the Google sign-in handler) |
| Refund | `payment.refunded` | refund notification |
| Course completed | `enrollment.completed` | certificate job → worker-thread PDF → `certificate.issued` (Redis Streams) → notification |

Deliberately **synchronous**: reads, login/refresh, cart/wishlist edits, OTP emails, the authorised file endpoint, checkout price quotes (they need an immediate answer for the caller).

## 11. File storage design (`FileAsset` registry)

* Every stored file has one `FileAsset` row: owner, original name, generated stored name, storage key, MIME type, size, **provider it lives on**, category (`IMAGE|VIDEO|DOCUMENT|RESOURCE`), purpose, entity, status, timestamps. Other tables hold only an asset id.
* Layout: `/opt/application/uploads/{images,videos,documents,resources}/<yyyy>/<mm>/<uuid>.<ext>` (same prefixes as S3 keys / Cloudinary folders). Directories `0750`, files `0640`.
* **No raw directory is exposed.** All reads go through `GET /api/files/:assetId[?t=<token>][&download=1]`: the path always comes from the database row; public images (avatars, thumbnails, intro videos) need no token; everything else needs a short-lived HMAC token minted only for entitled users (enrolled learner / creator / certificate owner). Local ⇒ streamed with Range; S3 ⇒ 302 to a 10-minute presigned URL; Cloudinary ⇒ 302 to the CDN (`f_auto,q_auto`, `fl_attachment` for downloads). HTML/SVG/JS/XML are always attachments; `nosniff` always.
* Provider rules enforced in the backend before any bytes move: extension + MIME + size per category; executables refused; **Cloudinary accepts images and video only**. Switching provider (Admin / Super Admin → Storage, env default `STORAGE_PROVIDER`) affects new uploads only; old files keep working through their own provider.
* Consistency: metadata and storage are written together — if the DB insert fails the uploaded object is deleted; deletions are events with retry. Not covered: a crash *between* the provider upload and the DB insert can leave an orphan object (a periodic reconciliation job comparing storage listings with `FileAsset` would close that; not implemented).
* Tokens are bearer capabilities: a leaked, still-valid link works until it expires (1–6 h, like a presigned URL).

> **Operational check:** `GET /api/health/events` reports the Dapr sidecar, the SDK subscription server, registered subscriptions and the outbox backlog (503 = events are not flowing). Tests: [testing/backend-events-testing.md](testing/backend-events-testing.md).

<!-- BEGIN:GENERATED-EVENT-LOCATIONS (npm run docs:events) -->
## Where events are produced and consumed (generated)

Regenerated by `npm run docs:events` from the source — do not edit between the markers. Full per-event detail: [EVENT_CATALOG.md](EVENT_CATALOG.md).

| Topic | Transport | Producer — written at | Consumer (Inbox scope) — registered at |
| --- | --- | --- | --- |
| `cache.invalidate` | Redis Streams | — (not produced in code) | — (no consumer yet) |
| `certificate.issued` | Redis Streams | `queue` — `src/common/queue/certificate.processor.ts:98` | `notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:20` |
| `course.archived` | Kafka | `course` — `src/modules/course/course.controller.ts:133` | `course-catalog-projector` — `src/projectors/course-catalog.projector.ts:23` |
| `course.created` | Kafka | `course` — `src/modules/course/commands/create-course.handler.ts:34` | `course-catalog-projector` — `src/projectors/course-catalog.projector.ts:20` |
| `course.pending_review` | Kafka | `course` — `src/modules/course/commands/submit-course.handler.ts:25` | `admin-alerts-consumer` — `src/projectors/notification-inbox.projector.ts:27` |
| `course.published` | Kafka | `course` — `src/modules/course/commands/approve-reject-course.handler.ts:21` | `course-catalog-projector` — `src/projectors/course-catalog.projector.ts:21`<br>`notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:14` |
| `course.rejected` | Kafka | `course` — `src/modules/course/commands/approve-reject-course.handler.ts:45` | `notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:28` |
| `course.updated` | Kafka | `course` — `src/modules/course/course-media.controller.ts:101`<br>`course` — `src/modules/course/course.controller.ts:123`<br>`course` — `src/modules/course/course.controller.ts:145` | `course-catalog-projector` — `src/projectors/course-catalog.projector.ts:22` |
| `enrollment.completed` | Kafka | `enrollment` — `src/modules/enrollment/commands/lesson-progress.handler.ts:123`<br>`enrollment` — `src/modules/enrollment/commands/update-progress.handler.ts:21` | `certificate-job-enqueuer` — `src/common/queue/queue.module.ts:29`<br>`learning-snapshot-projector` — `src/projectors/learning-snapshot.projector.ts:12` |
| `enrollment.created` | Kafka | `enrollment` — `src/modules/enrollment/commands/create-enrollment.handler.ts:21`<br>`payment` — `src/modules/payment/commands/checkout.handler.ts:278`<br>`payment` — `src/modules/payment/commands/checkout.handler.ts:312` | `course-catalog-projector` — `src/projectors/course-catalog.projector.ts:25`<br>`learning-snapshot-projector` — `src/projectors/learning-snapshot.projector.ts:11`<br>`notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:15` |
| `file.deleted` | Kafka | `storage` — `src/common/storage/file-cleanup.consumer.ts:27` | — (no consumer yet) |
| `file.deletion.requested` | Kafka | `storage` — `src/common/storage/storage.service.ts:182` | `file-cleanup-consumer` — `src/common/storage/file-cleanup.consumer.ts:18` |
| `file.uploaded` | Kafka | `storage` — `src/common/storage/storage.service.ts:153` | — (no consumer yet) |
| `notification.created` | Redis Streams | — (not produced in code) | — (no consumer yet) |
| `payment.checkout.created` | Kafka | `payment` — `src/modules/payment/commands/checkout.handler.ts:108` | — (no consumer yet) |
| `payment.completed` | Kafka | `payment` — `src/modules/payment/commands/checkout.handler.ts:268`<br>`payment` — `src/modules/payment/commands/checkout.handler.ts:309` | `learning-snapshot-projector` — `src/projectors/learning-snapshot.projector.ts:13`<br>`notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:16` |
| `payment.refunded` | Kafka | `payment` — `src/modules/payment/commands/checkout.handler.ts:206` | `notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:21` |
| `payout.processed` | Kafka | `payout` — `src/modules/payout/commands/process-payout.handler.ts:18` | `notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:19` |
| `payout.requested` | Kafka | `payout` — `src/modules/payout/commands/request-payout.handler.ts:34` | `notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:18` |
| `progress.updated` | Redis Streams | `enrollment` — `src/modules/enrollment/commands/lesson-progress.handler.ts:123`<br>`enrollment` — `src/modules/enrollment/commands/update-progress.handler.ts:21` | — (no consumer yet) |
| `review.created` | Kafka | `review` — `src/modules/review/commands/create-review.handler.ts:17` | `course-catalog-projector` — `src/projectors/course-catalog.projector.ts:24`<br>`notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:17` |
| `storage.provider.changed` | Kafka | `storage` — `src/common/storage/storage.service.ts:104` | `storage-config-consumer` — `src/common/storage/storage-config.consumer.ts:18` |
| `user.google.linked` | Kafka | `auth` — `src/modules/auth/commands/google-auth.handler.ts:43`<br>`auth` — `src/modules/auth/commands/google-link.handler.ts:55` | `notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:22` |
| `user.google.unlinked` | Kafka | `auth` — `src/modules/auth/commands/google-link.handler.ts:76` | `notification-inbox-projector` — `src/projectors/notification-inbox.projector.ts:23` |
| `user.login` | Redis Streams | `auth` — `src/modules/auth/commands/login-user.handler.ts:41` | — (no consumer yet) |
| `user.promoted` | Kafka | `auth` — `src/modules/auth/commands/promote-to-creator.handler.ts:16` | — (no consumer yet) |
| `user.registered` | Kafka | `auth` — `src/modules/auth/commands/google-auth.handler.ts:75`<br>`auth` — `src/modules/auth/commands/register-user.handler.ts:21` | `welcome-consumer` — `src/projectors/notification-inbox.projector.ts:25` |

### Dapr SDK, Kafka and Redis — where each piece lives

| Step / piece | What it does | Location |
| --- | --- | --- |
| Producer API | Transactional **Outbox**: `outboxEvent.create(...)` inside the business transaction (see §3 for every call site) | `backend/prisma/schema.prisma:353` |
| Outbox relay — claim | `UPDATE … FOR UPDATE SKIP LOCKED … RETURNING` lease of due rows (multi-instance safe) | `backend/src/common/outbox/outbox-relay.service.ts:97` |
| Outbox relay — publish | `EventBusService.publish(transport, envelope)` per transport, retry / backoff / dead-letter | `backend/src/common/outbox/outbox-relay.service.ts:136` |
| Dapr SDK client | `new DaprClient({ daprHost, daprPort })` (host from `DAPR_HOST`, default 127.0.0.1) | `backend/src/common/events/event-bus.service.ts:241` |
| Dapr SDK publish | `client.pubsub.publish(pubsub, topic, envelope, { metadata: partitionKey, cloudevent.id/type })` | `backend/src/common/events/event-bus.service.ts:86` |
| Transport routing | `PUBSUB` map: kafka → `pubsub.durable`, redis → `pubsub.immediate`; per-event transport from the catalog (`transportsFor`) | `backend/src/common/events/event-bus.service.ts:26` |
| Dapr SDK server | `new DaprServer({ serverPort: DAPR_APP_PORT })` — the endpoint the sidecar pushes events to | `backend/src/common/events/event-bus.service.ts:135` |
| Subscription — topic | `server.pubsub.subscribeWithOptions(pubsub, topic, { callback, deadLetterTopic })` | `backend/src/common/events/event-bus.service.ts:147` |
| Subscription — dead-letter topic | `subscribeWithOptions(pubsub, dlq.<topic>, { callback })` → persists a `DeadLetterEvent` | `backend/src/common/events/event-bus.service.ts:153` |
| Ack contract (callback) | `onTransportMessage` → `SUCCESS` / `RETRY` / `DROP` (poison → `dlq.<topic>`) | `backend/src/common/events/event-bus.service.ts:164` |
| Dead-letter handler | `onDeadLetter` → `deadLetterEvent.upsert` + `multihub_dead_letter_events_total` | `backend/src/common/events/event-bus.service.ts:187` |
| Consumer idempotency | `InboxService.process(consumer, eventId, …)` — one Inbox record per (event, consumer) | `backend/src/common/inbox/inbox.service.ts:32` |
| Per-consumer fan-out | `EventBusService.deliver` runs each consumer inside its own Inbox scope | `backend/src/common/events/event-bus.service.ts:105` |
| Health endpoint | `GET /api/health/events` — sidecar, SDK server, subscriptions, outbox backlog (503 = events not flowing) | `backend/src/common/events/event-health.controller.ts:16` |
| Kafka component | Dapr `pubsub.durable` (brokers, consumerGroup, `initialOffset: oldest`) | `infra/dapr/components/pubsub.durable.yaml:6` |
| Redis Streams component | Dapr `pubsub.immediate` (consumerID = consumer group, processingTimeout, redeliverInterval) | `infra/dapr/components/pubsub.immediate.yaml:7` |
| Resiliency policy | inbound exponential retry (6×, ≤30s) before dead-lettering; short outbound retry (the Outbox is the real retry) | `infra/dapr/components/resiliency.yaml:10` |
| Dapr sidecar container | `backend-dapr` (`daprio/daprd`, shares the backend network namespace, `-app-port` = SDK server) | `docker-compose.yml:273` |
| Kafka broker container | `kafka` (KRaft single node) | `docker-compose.yml:112` |
| Redis container | `redis` (Streams + BullMQ) | `docker-compose.yml:74` |
| Test: Dapr adapter (mocked SDK) | publish metadata, subscriptions, ack contract, DLQ — runs in `backend-unit` | `backend/test/unit/events/event-bus-dapr.spec.ts:68` |
| Test: real brokers | Dapr SDK → sidecar → Kafka + Redis Streams (retry + dead-letter) — `./scripts/test.sh events` | `backend/test/dapr/dapr-kafka-redis.spec.ts:36` |
| Test stack | `kafka-test` + `redis-test` + `daprd-test` + `backend-dapr-e2e` | `docker-compose.test.yml:125` |
<!-- END:GENERATED-EVENT-LOCATIONS -->
