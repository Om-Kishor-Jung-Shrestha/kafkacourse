# Event catalog (generated — do not edit)

Source of truth: `backend/src/shared/events/event-catalog.ts`. Regenerate with `npm run docs:events` (from `backend/`).
Paths are relative to `backend/`.

## 1. Event catalog

| Event / topic | Ver | Owner | Transport | Consumers (Inbox scope) | Payload | Dead-letter topic |
| --- | --- | --- | --- | --- | --- | --- |
| `user.registered` | v1 | auth | Kafka (`pubsub.durable`) | `welcome-consumer` | `userId`:string, `email`:string, `firstName`?:string, `via`?:string | `dlq.user.registered` |
| `user.promoted` | v1 | auth | Kafka (`pubsub.durable`) | — (none yet) | `userId`:string | `dlq.user.promoted` |
| `user.google.linked` | v1 | auth | Kafka (`pubsub.durable`) | `notification-inbox-projector` | `userId`:string, `email`:string, `googleEmail`?:string | `dlq.user.google.linked` |
| `user.google.unlinked` | v1 | auth | Kafka (`pubsub.durable`) | `notification-inbox-projector` | `userId`:string, `email`:string | `dlq.user.google.unlinked` |
| `user.login` | v1 | auth | Redis Streams (`pubsub.immediate`) | — (none yet) | `userId`:string, `ip`:string | `dlq.user.login` |
| `course.created` | v1 | course | Kafka (`pubsub.durable`) | `course-catalog-projector` | `courseId`:string, `creatorId`:string, `title`:string, `slug`:string | `dlq.course.created` |
| `course.pending_review` | v1 | course | Kafka (`pubsub.durable`) | `admin-alerts-consumer` | `courseId`:string | `dlq.course.pending_review` |
| `course.published` | v1 | course | Kafka (`pubsub.durable`) | `course-catalog-projector`, `notification-inbox-projector` | `courseId`:string, `creatorId`:string, `creatorEmail`:string, `title`:string | `dlq.course.published` |
| `course.rejected` | v1 | course | Kafka (`pubsub.durable`) | `notification-inbox-projector` | `courseId`:string, `reason`?:string | `dlq.course.rejected` |
| `course.updated` | v1 | course | Kafka (`pubsub.durable`) | `course-catalog-projector` | `courseId`:string | `dlq.course.updated` |
| `course.archived` | v1 | course | Kafka (`pubsub.durable`) | `course-catalog-projector` | `courseId`:string | `dlq.course.archived` |
| `review.created` | v1 | review | Kafka (`pubsub.durable`) | `course-catalog-projector`, `notification-inbox-projector` | `reviewId`:string, `courseId`:string, `rating`:number | `dlq.review.created` |
| `review.updated` | v1 | review | Kafka (`pubsub.durable`) | `course-catalog-projector` | `reviewId`:string, `courseId`:string, `rating`:number | `dlq.review.updated` |
| `review.deleted` | v1 | review | Kafka (`pubsub.durable`) | `course-catalog-projector` | `reviewId`:string, `courseId`:string | `dlq.review.deleted` |
| `enrollment.created` | v1 | enrollment | Kafka (`pubsub.durable`) | `course-catalog-projector`, `notification-inbox-projector`, `learning-snapshot-projector` | `userId`:string, `courseId`:string | `dlq.enrollment.created` |
| `enrollment.completed` | v1 | enrollment | Kafka (`pubsub.durable`) | `learning-snapshot-projector`, `certificate-job-enqueuer` | `enrollmentId`:string, `userId`:string, `courseId`:string, `progress`:number | `dlq.enrollment.completed` |
| `progress.updated` | v1 | enrollment | Redis Streams (`pubsub.immediate`) | — (none yet) | `enrollmentId`:string, `userId`:string, `courseId`:string, `progress`:number | `dlq.progress.updated` |
| `payment.checkout.created` | v1 | payment | Kafka (`pubsub.durable`) | — (none yet) | `userId`:string, `orderId`:string, `sessionId`:string, `amountCents`:number | `dlq.payment.checkout.created` |
| `payment.completed` | v1 | payment | Kafka (`pubsub.durable`) | `notification-inbox-projector`, `learning-snapshot-projector` | `paymentId`:string, `orderId`?:string, `userId`:string, `courseId`:string, `amountCents`:number | `dlq.payment.completed` |
| `payment.refunded` | v1 | payment | Kafka (`pubsub.durable`) | `notification-inbox-projector` | `paymentId`:string, `userId`:string, `courseId`:string, `amountCents`:number | `dlq.payment.refunded` |
| `payout.requested` | v1 | payout | Kafka (`pubsub.durable`) | `notification-inbox-projector` | `payoutId`:string, `creatorId`:string, `amountCents`:number | `dlq.payout.requested` |
| `payout.processed` | v1 | payout | Kafka (`pubsub.durable`) | `notification-inbox-projector` | `payoutId`:string, `creatorId`:string, `status`:string, `amountCents`:number | `dlq.payout.processed` |
| `file.uploaded` | v1 | storage | Kafka (`pubsub.durable`) | — (none yet) | `assetId`:string, `category`:string, `purpose`:string, `provider`:string, `sizeBytes`:number, `ownerId`?:string | `dlq.file.uploaded` |
| `file.deletion.requested` | v1 | storage | Kafka (`pubsub.durable`) | `file-cleanup-consumer` | `assetId`:string, `provider`:string, `fileKey`:string, `mimeType`?:string | `dlq.file.deletion.requested` |
| `file.deleted` | v1 | storage | Kafka (`pubsub.durable`) | — (none yet) | `assetId`:string, `provider`:string | `dlq.file.deleted` |
| `storage.provider.changed` | v1 | storage | Kafka (`pubsub.durable`) | `storage-config-consumer` | `previous`:string, `current`:string, `changedBy`:string | `dlq.storage.provider.changed` |
| `certificate.issued` | v1 | enrollment | Redis Streams (`pubsub.immediate`) | `notification-inbox-projector` | `enrollmentId`:string, `userId`:string, `courseId`:string, `certificateCode`:string | `dlq.certificate.issued` |
| `notification.created` | v1 | notification | Redis Streams (`pubsub.immediate`) | — (none yet) | `notificationId`:string, `userId`:string | `dlq.notification.created` |
| `cache.invalidate` | v1 | platform | Redis Streams (`pubsub.immediate`) | — (none yet) | `key`:string | `dlq.cache.invalidate` |

## 2. Routing map — where each event is produced and where it is consumed

One row per topic. **Producer** = the module + the line that writes the outbox row (inside the business transaction); the
outbox relay then publishes it. **Consumer** = the Inbox scope + the line of its `bus.subscribe(...)` call.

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

## 3. Who produces? (generated from the source)

Every row is one `outboxEvent.create(...)` call (or one call of a helper that wraps it). Nothing is published directly: producers only write
to the Outbox in the same DB transaction as the business change; `src/common/outbox/outbox-relay.service.ts` publishes the rows via `EventBusService.publish`.

| Topic | Producer module | Producer class | Written at |
| --- | --- | --- | --- |
| `certificate.issued` | `queue` | `CertificateProcessor` | `src/common/queue/certificate.processor.ts:98` |
| `course.archived` | `course` | `CourseController` | `src/modules/course/course.controller.ts:133` |
| `course.created` | `course` | `CreateCourseHandler` | `src/modules/course/commands/create-course.handler.ts:34` |
| `course.pending_review` | `course` | `SubmitCourseHandler` | `src/modules/course/commands/submit-course.handler.ts:25` |
| `course.published` | `course` | `ApproveRejectCourseHandler` | `src/modules/course/commands/approve-reject-course.handler.ts:21` |
| `course.rejected` | `course` | `ApproveRejectCourseHandler` | `src/modules/course/commands/approve-reject-course.handler.ts:45` |
| `course.updated` | `course` | `CourseMediaController` | `src/modules/course/course-media.controller.ts:101` |
| `course.updated` | `course` | `CourseController` | `src/modules/course/course.controller.ts:123` |
| `course.updated` | `course` | `CourseController` | `src/modules/course/course.controller.ts:145` |
| `enrollment.completed` | `enrollment` | `LessonProgressHandler` | `src/modules/enrollment/commands/lesson-progress.handler.ts:123` |
| `enrollment.completed` | `enrollment` | `UpdateProgressHandler` | `src/modules/enrollment/commands/update-progress.handler.ts:21` |
| `enrollment.created` | `enrollment` | `CreateEnrollmentHandler` | `src/modules/enrollment/commands/create-enrollment.handler.ts:21` |
| `enrollment.created` | `payment` | `CheckoutHandler` | `src/modules/payment/commands/checkout.handler.ts:278` |
| `enrollment.created` | `payment` | `CheckoutHandler` | `src/modules/payment/commands/checkout.handler.ts:312` |
| `file.deleted` | `storage` | `FileCleanupConsumer` | `src/common/storage/file-cleanup.consumer.ts:27` |
| `file.deletion.requested` | `storage` | `StorageService` | `src/common/storage/storage.service.ts:182` |
| `file.uploaded` | `storage` | `StorageService` | `src/common/storage/storage.service.ts:153` |
| `payment.checkout.created` | `payment` | `CheckoutHandler` | `src/modules/payment/commands/checkout.handler.ts:108` |
| `payment.completed` | `payment` | `CheckoutHandler` | `src/modules/payment/commands/checkout.handler.ts:268` |
| `payment.completed` | `payment` | `CheckoutHandler` | `src/modules/payment/commands/checkout.handler.ts:309` |
| `payment.refunded` | `payment` | `CheckoutHandler` | `src/modules/payment/commands/checkout.handler.ts:206` |
| `payout.processed` | `payout` | `ProcessPayoutHandler` | `src/modules/payout/commands/process-payout.handler.ts:18` |
| `payout.requested` | `payout` | `RequestPayoutHandler` | `src/modules/payout/commands/request-payout.handler.ts:34` |
| `progress.updated` | `enrollment` | `LessonProgressHandler` | `src/modules/enrollment/commands/lesson-progress.handler.ts:123` |
| `progress.updated` | `enrollment` | `UpdateProgressHandler` | `src/modules/enrollment/commands/update-progress.handler.ts:21` |
| `review.created` | `review` | `CreateReviewHandler` | `src/modules/review/commands/create-review.handler.ts:17` |
| `storage.provider.changed` | `storage` | `StorageService` | `src/common/storage/storage.service.ts:104` |
| `user.google.linked` | `auth` | `GoogleAuthHandler` | `src/modules/auth/commands/google-auth.handler.ts:43` |
| `user.google.linked` | `auth` | `GoogleLinkHandler` | `src/modules/auth/commands/google-link.handler.ts:55` |
| `user.google.unlinked` | `auth` | `GoogleLinkHandler` | `src/modules/auth/commands/google-link.handler.ts:76` |
| `user.login` | `auth` | `LoginUserHandler` | `src/modules/auth/commands/login-user.handler.ts:41` |
| `user.promoted` | `auth` | `PromoteToCreatorHandler` | `src/modules/auth/commands/promote-to-creator.handler.ts:16` |
| `user.registered` | `auth` | `GoogleAuthHandler` | `src/modules/auth/commands/google-auth.handler.ts:75` |
| `user.registered` | `auth` | `RegisterUserHandler` | `src/modules/auth/commands/register-user.handler.ts:21` |

## 4. Who listens? (generated from the source)

Every row is one `bus.subscribe(...)` call. The **consumer** column is the Inbox scope (its idempotency + retry unit); the file is where the handler lives.

| Topic | Consumer (Inbox scope) | Consumer class | Registered at |
| --- | --- | --- | --- |
| `certificate.issued` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:20` |
| `course.archived` | `course-catalog-projector` | `CourseCatalogProjector` | `src/projectors/course-catalog.projector.ts:23` |
| `course.created` | `course-catalog-projector` | `CourseCatalogProjector` | `src/projectors/course-catalog.projector.ts:20` |
| `course.pending_review` | `admin-alerts-consumer` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:27` |
| `course.published` | `course-catalog-projector` | `CourseCatalogProjector` | `src/projectors/course-catalog.projector.ts:21` |
| `course.published` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:14` |
| `course.rejected` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:28` |
| `course.updated` | `course-catalog-projector` | `CourseCatalogProjector` | `src/projectors/course-catalog.projector.ts:22` |
| `enrollment.completed` | `certificate-job-enqueuer` | `QueueModule` | `src/common/queue/queue.module.ts:29` |
| `enrollment.completed` | `learning-snapshot-projector` | `LearningSnapshotProjector` | `src/projectors/learning-snapshot.projector.ts:12` |
| `enrollment.created` | `course-catalog-projector` | `CourseCatalogProjector` | `src/projectors/course-catalog.projector.ts:25` |
| `enrollment.created` | `learning-snapshot-projector` | `LearningSnapshotProjector` | `src/projectors/learning-snapshot.projector.ts:11` |
| `enrollment.created` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:15` |
| `file.deletion.requested` | `file-cleanup-consumer` | `FileCleanupConsumer` | `src/common/storage/file-cleanup.consumer.ts:18` |
| `payment.completed` | `learning-snapshot-projector` | `LearningSnapshotProjector` | `src/projectors/learning-snapshot.projector.ts:13` |
| `payment.completed` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:16` |
| `payment.refunded` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:21` |
| `payout.processed` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:19` |
| `payout.requested` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:18` |
| `review.created` | `course-catalog-projector` | `CourseCatalogProjector` | `src/projectors/course-catalog.projector.ts:24` |
| `review.created` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:17` |
| `storage.provider.changed` | `storage-config-consumer` | `StorageConfigConsumer` | `src/common/storage/storage-config.consumer.ts:18` |
| `user.google.linked` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:22` |
| `user.google.unlinked` | `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:23` |
| `user.registered` | `welcome-consumer` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts:25` |

## 5. Consumer groups

There are **two layers** of consumer group. They are different things:

### 5a. Transport-level groups (what the broker sees)

All modules share one Dapr app-id, so the whole backend is **one** consumer of each broker. Read from `infra/dapr/components/*.yaml` and `docker-compose.yml`.

| Transport | Dapr component | Consumer group | Where it is configured |
| --- | --- | --- | --- |
| Kafka | `pubsub.durable` | `multihub-backend-group` | `infra/dapr/components/pubsub.durable.yaml` (`consumerGroup`) |
| Redis Streams | `pubsub.immediate` | group = Dapr app-id `multihub-backend`; consumer name `multihub-backend` | `docker-compose.yml` (`-app-id`) + `infra/dapr/components/pubsub.immediate.yaml` (`consumerID`) |

The subscriptions themselves are registered at start-up in `src/common/events/event-bus.service.ts` (`onApplicationBootstrap` → `subscribeWithOptions`), one per topic + one for `dlq.<topic>`.
Inspect them live: Kafka UI → *Consumers* (`http://localhost:8090`), RedisInsight → Streams → consumer groups (`http://localhost:5540`).

### 5b. In-app groups = Inbox scopes (what the code sees)

Inside the single broker-level consumer, each scope below is an independent consumer: its own idempotency record (`InboxEvent`, unique on `eventId + consumer`) and its own retry.
A redelivered event re-runs only the scopes that have not succeeded yet.

| Inbox scope (consumer group) | Class | File | Topics it consumes |
| --- | --- | --- | --- |
| `admin-alerts-consumer` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts` | `course.pending_review` |
| `certificate-job-enqueuer` | `QueueModule` | `src/common/queue/queue.module.ts` | `enrollment.completed` |
| `course-catalog-projector` | `CourseCatalogProjector` | `src/projectors/course-catalog.projector.ts` | `course.archived`, `course.created`, `course.published`, `course.updated`, `enrollment.created`, `review.created` |
| `file-cleanup-consumer` | `FileCleanupConsumer` | `src/common/storage/file-cleanup.consumer.ts` | `file.deletion.requested` |
| `learning-snapshot-projector` | `LearningSnapshotProjector` | `src/projectors/learning-snapshot.projector.ts` | `enrollment.completed`, `enrollment.created`, `payment.completed` |
| `notification-inbox-projector` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts` | `certificate.issued`, `course.published`, `course.rejected`, `enrollment.created`, `payment.completed`, `payment.refunded`, `payout.processed`, `payout.requested`, `review.created`, `user.google.linked`, `user.google.unlinked` |
| `storage-config-consumer` | `StorageConfigConsumer` | `src/common/storage/storage-config.consumer.ts` | `storage.provider.changed` |
| `welcome-consumer` | `NotificationInboxProjector` | `src/projectors/notification-inbox.projector.ts` | `user.registered` |

Kafka events are partitioned by aggregate id (per-aggregate ordering). Redis Streams events carry no ordering guarantee.

## 6. Transport (Dapr SDK) and infrastructure locations

Everything between "a service wrote an event" and "a consumer handled it", with where each piece lives. Paths are relative to the repository root.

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

## 7. Reserved events (declared in the catalog, no producer yet)

These names are part of the contract but nothing writes them to the Outbox today. `test/unit/events/architecture.spec.ts` allow-lists exactly these, so a **new** catalog event without a producer fails the build, and an event listed here that gains a producer must be removed from the allow-list.

| Event | Transport | Has a consumer? |
| --- | --- | --- |
| `notification.created` | Redis Streams | no |
| `cache.invalidate` | Redis Streams | no |

### End-to-end path

```text
producer (§3)  →  outboxEvent.create  (same DB transaction as the business change)
              →  OutboxRelayService.claim → EventBusService.publish
              →  DaprClient.pubsub.publish ─► Dapr sidecar ─► Kafka (pubsub.durable)  |  Redis Streams (pubsub.immediate)
              ─► sidecar ─► DaprServer subscription callback (onTransportMessage)
              →  InboxService.process(consumer, eventId)  →  consumer handler (§4)
                   SUCCESS = ack · RETRY = redeliver (Dapr resiliency) · DROP / retries exhausted → dlq.<topic> → DeadLetterEvent
```
