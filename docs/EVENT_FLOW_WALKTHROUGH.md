# How the event-driven flow actually works — a code walkthrough

*Companion to [EVENT_ARCHITECTURE.md](./EVENT_ARCHITECTURE.md) (audit, guarantees) and the generated [EVENT_CATALOG.md](./EVENT_CATALOG.md) (every event and who listens).
This page follows ONE real event through the real code so you can see where the producer, the broker, the consumer group and the consumers are.
Snippets are copied from the repository with their `file:line` (line numbers drift as the code changes — search for the quoted text).*

---

## 1. The idea in 60 seconds

**A producer never calls a consumer.** It writes a *fact* ("enrollment completed") into its own database transaction. Everything else reacts to that fact, asynchronously, through a broker.

```
 HTTP request                          (one DB transaction)
 POST /enrollments/:id/lessons/:l/complete
        │
        ▼
 ┌──────────────────────┐   same tx   ┌───────────────┐
 │ business tables      │────────────▶│ OutboxEvent   │   "a fact that must be published"
 │ (Enrollment.progress)│             │  topic=enrollment.completed
 └──────────────────────┘             └──────┬────────┘
                                             │  polled every 500 ms, rows LEASED (FOR UPDATE SKIP LOCKED)
                                             ▼
                                   ┌──────────────────┐   DaprClient.pubsub.publish()
                                   │ OutboxRelayService│────────────────────────────┐
                                   └──────────────────┘                             ▼
                                                                         ┌─────────────────┐
                                                                         │ Dapr sidecar    │  (container backend-dapr)
                                                                         └────────┬────────┘
                                          catalog says: Kafka  ─────────────────▶ │ ─────▶ topic "enrollment.completed"
                                          catalog says: Redis  ─────────────────▶ │ ─────▶ stream "certificate.issued"
                                                                                  │
   KAFKA CONSUMER GROUP "multihub-backend-group"  (config: infra/dapr/components/pubsub.durable.yaml)
   = the Dapr sidecar. It reads the topic, commits the offset only after the app answers SUCCESS.
                                                                                  │ HTTP POST  → :3002 (Dapr SDK server inside the backend)
                                                                                  ▼
                                                                  EventBusService.onTransportMessage()
                                                                                  │
                                            for EACH in-process consumer of that topic:
                                                                                  ▼
                                                   InboxService.process(consumer, eventId, handler)
                                                    ├── already PROCESSED?  → skip (duplicate)
                                                    └── run handler ── fails? → throw → RETRY → broker redelivers
                                                                                  │
                          ┌───────────────────────────────┬───────────────────────┴─────────────┐
                          ▼                               ▼                                       ▼
          learning-snapshot-projector      certificate-job-enqueuer                 (more consumers…)
          (updates a read model)           (adds a BullMQ job) ──▶ CertificateProcessor ──▶ worker thread renders the PDF
                                                                          │ writes FileAsset + OutboxEvent(certificate.issued)
                                                                          ▼
                                                              …the same loop again, this time over Redis Streams…
```

There are **two different "consumer" levels**, and mixing them up is the usual confusion:

| Level | What it is | Where it is defined |
| --- | --- | --- |
| **Broker consumer group** | A real Kafka consumer group / Redis Streams group. **Exactly one for the whole backend**, and the *Dapr sidecar* is the member — not your Node code. | `infra/dapr/components/pubsub.durable.yaml` (`consumerGroup`), `docker-compose.yml` (`-app-id multihub-backend`) |
| **In-process consumer** | A handler registered with `bus.subscribe(topic, handler, { consumer: 'name' })`. Several can listen to one topic; each has its **own Inbox scope** (own idempotency, own retry). | the files listed in [EVENT_CATALOG.md → "Who listens?"](./EVENT_CATALOG.md) |

---

## 2. Reading map

| You want to see… | Open |
| --- | --- |
| The list of events, transports, payload shapes, consumers | `backend/src/shared/events/event-catalog.ts` |
| The envelope every event travels in | `backend/src/shared/events/event-envelope.ts` |
| A **producer** (writes the outbox row) | e.g. `backend/src/modules/enrollment/commands/lesson-progress.handler.ts` |
| A **Redis Streams** producer / consumer | §3b below; `src/modules/auth/commands/login-user.handler.ts` (producer), `src/projectors/notification-inbox.projector.ts` (consumer) |
| The relay (outbox → broker) | `backend/src/common/outbox/outbox-relay.service.ts` |
| Publish + subscribe + ack contract (Dapr SDK) | `backend/src/common/events/event-bus.service.ts` |
| Idempotency | `backend/src/common/inbox/inbox.service.ts` |
| **Consumers** | `backend/src/projectors/*.ts`, `backend/src/common/queue/queue.module.ts`, `backend/src/common/storage/file-cleanup.consumer.ts`, `storage-config.consumer.ts` |
| Background jobs / CPU threads | `backend/src/common/queue/` |
| Broker + consumer-group config | `infra/dapr/components/*.yaml`, `docker-compose.yml` |

---

## 3. Worked example — a learner finishes the last lesson

### Step 1 — the producer records the fact (inside the business transaction)
The HTTP handler updates the enrollment **and** inserts an `OutboxEvent` row in the *same* DB transaction. If the transaction rolls back, the event never existed; if it commits, the event is guaranteed to be published eventually. There is no `bus.publish()` call and no knowledge of who will react.

`src/modules/enrollment/commands/lesson-progress.handler.ts:141`

```ts
    progress,
    status: isComplete ? 'COMPLETED' : enrollment.status === 'COMPLETED' ? 'ACTIVE' : enrollment.status,
    completedAt: isComplete ? enrollment.completedAt ?? new Date() : null,
  },
});

await tx.outboxEvent.create({
  data: {
    aggregateType: 'Enrollment',
    aggregateId: enrollmentId,
    eventType: justCompleted ? 'EnrollmentCompletedEvent' : 'ProgressUpdatedEvent',
    payload: { enrollmentId, userId, courseId: enrollment.courseId, progress },
    topic: justCompleted ? 'enrollment.completed' : 'progress.updated',
    component: justCompleted ? 'durable' : 'immediate',
  },
});

return {
```


### Step 2 — the event's contract
`topic: 'enrollment.completed'` is looked up in the catalog. This one entry decides the **transport** (Kafka), the owner, the payload schema and the expected consumers. A test fails if code writes a topic that is not in the catalog.

`src/shared/events/event-catalog.ts:70`

```ts
kafka('enrollment.completed', 'enrollment', { enrollmentId: 's', userId: 's', courseId: 's', progress: 'n' }, [CONSUMERS.learning, CONSUMERS.certificate]),
```
`src/shared/events/event-catalog.ts:84`

```ts
redis('certificate.issued', 'enrollment', { enrollmentId: 's', userId: 's', courseId: 's', certificateCode: 's' }, [CONSUMERS.notifications], 'jobs'),
```


### Step 3 — the relay claims the row
`OutboxRelayService` polls. The `FOR UPDATE SKIP LOCKED` + lease means two backend instances (or two overlapping ticks) can never publish the same row at once.

`src/common/outbox/outbox-relay.service.ts:97`

```ts
async claim(limit: number): Promise<ClaimedOutboxRow[]> {
  const leaseSeconds = env.outboxLeaseMs / 1000;
  // Prisma stores timestamps as UTC without a zone, so compare against UTC "now" explicitly (a server in
  // another time zone would otherwise skew leases/backoff).
  const rows = await this.prisma.$queryRaw<ClaimedOutboxRow[]>`
    UPDATE "OutboxEvent"
       SET "lockedUntil" = (NOW() AT TIME ZONE 'UTC') + make_interval(secs => ${leaseSeconds}::double precision)
     WHERE id IN (
       SELECT id FROM "OutboxEvent"
        WHERE published = false
          AND "deadLetteredAt" IS NULL
          AND ("nextAttemptAt" IS NULL OR "nextAttemptAt" <= (NOW() AT TIME ZONE 'UTC'))
          AND ("lockedUntil" IS NULL OR "lockedUntil" < (NOW() AT TIME ZONE 'UTC'))
        ORDER BY "timestamp" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
     )
    RETURNING id, "aggregateType", "aggregateId", "eventType", payload, "timestamp", topic, component,
              version, "correlationId", "causationId", "deliveredTransports", "retryCount"`;
  // RETURNING does not preserve the subquery's ORDER BY — restore creation order so events of one aggregate
  // are published (and therefore partitioned in Kafka) in the order they happened.
  return rows.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
}
```


### Step 4 — publish to the right transport (once per transport)
The relay validates the payload against the catalog, wraps it in the envelope, and publishes to each transport the catalog requires. Success per transport is remembered in `deliveredTransports`, so a Redis failure can never re-publish to Kafka. Failures back off exponentially and finally dead-letter.

`src/common/outbox/outbox-relay.service.ts:133`

```ts
for (const transport of required) {
  if (delivered.has(transport)) continue;
  try {
    await this.bus.publish(transport, envelope);
    delivered.add(transport);
    this.metrics.outboxEventsPublishedTotal.inc({ aggregate_type: row.aggregateType, topic: row.topic });
  } catch (err) {
    lastError = err as Error;
    this.metrics.outboxPublishFailuresTotal.inc({ topic: row.topic, transport });
    this.logger.error(`outbox publish to ${transport} failed for ${row.id} (${row.topic}): ${lastError.message}`, lastError.stack, 'OutboxRelay');
    // keep going: the other transports are independent
  }
```


The actual call — the **official Dapr SDK**, addressing the Dapr *component* by name (`pubsub.durable` = Kafka, `pubsub.immediate` = Redis Streams):

`src/common/events/event-bus.service.ts:76`

```ts
async publish(transport: Transport, envelope: EventEnvelope): Promise<void> {
  if (!env.daprEnabled) {
    await this.deliver(envelope.topic, envelope, transport);
    return;
  }
  const timer = this.metrics.daprPublishDurationMs.startTimer({ component: PUBSUB[transport], topic: envelope.topic });
  try {
    await this.getClient().pubsub.publish(PUBSUB[transport], envelope.topic, envelope, {
      contentType: 'application/json',
      metadata: {
        partitionKey: envelope.aggregate.id, // Kafka: events of one aggregate stay ordered
        'cloudevent.id': envelope.id, // CloudEvent id == our event id (broker-level dedupe/trace)
        'cloudevent.type': envelope.type,
      },
    });
    timer();
  } catch (err) {
    timer();
    throw err;
  }
}
```


### Step 5 — Kafka and the consumer group
Dapr writes the message to the Kafka topic `enrollment.completed`. **This is where the consumer group lives**: the Dapr sidecar container (`backend-dapr`) is a Kafka consumer in the group below, for the app-id `multihub-backend`. It is the sidecar — not your code — that holds the offsets.

`infra/dapr/components/pubsub.durable.yaml:10`

```yaml
  metadata:
    - name: brokers
      value: "kafka:9092"
    - name: consumerGroup
      value: "multihub-backend-group"
    - name: clientID
      value: "multihub-backend"
    - name: authRequired
      value: "false"
    - name: initialOffset
      value: "oldest"
scopes:
  - multihub-backend

```


`docker-compose.yml:269`

```yaml
  backend-dapr:
    image: daprio/daprd:1.14.4
    network_mode: "service:backend"
    command:
      [
        "./daprd",
        "-app-id", "multihub-backend",
        "-app-port", "3002",   # the Dapr SDK server in the backend (DAPR_APP_PORT), not the Nest HTTP port
        "-dapr-http-port", "3500",
        "-dapr-grpc-port", "50001",
        "-placement-host-address", "dapr-placement:50006",
        "-resources-path", "/components",
        "-config", "/config/appconfig.yaml",
        "-log-level", "info",
      ]
    volumes:
      - ./infra/dapr/components:/components
      - ./infra/dapr/configuration:/config
    depends_on:
      - backend
```


> `-app-port 3002` tells the sidecar *where to push the messages it reads*: the Dapr SDK server that the backend starts inside itself (see step 6).

### Step 6 — the backend tells Dapr which topics it wants
When the backend boots, `EventBusService.onApplicationBootstrap()` runs **after every module has registered its consumers**. It asks the bus "which topics have at least one consumer?" and subscribes the Dapr SDK server to exactly those topics (plus each topic's `dlq.*` dead-letter topic). This is the moment the "listening" starts — you can see it in the log line `Dapr SDK server listening on :3002; subscribed to N topic(s)`.

`src/common/events/event-bus.service.ts:139`

```ts
for (const topic of this.topics()) {
  for (const transport of transportsFor(topic)) {
    const pubsub = PUBSUB[transport];
    // Main subscription: the callback's status IS the ack. deadLetterTopic = where the sidecar sends
    // messages whose retries are exhausted (or that we DROP).
    await server.pubsub.subscribeWithOptions(pubsub, topic, {
      callback: (data: any) => this.onTransportMessage(topic, transport, data),
      deadLetterTopic: dlqTopicFor(topic),
    });
    // The dead-letter topic is an ordinary topic: subscribe to it to persist + alert.
    await server.pubsub.subscribeWithOptions(pubsub, dlqTopicFor(topic), {
      callback: (data: any) => this.onDeadLetter(topic, data),
    });
  }
}
await server.start();
this.server = server;
```


### Step 7 — a message arrives; the answer IS the acknowledgement
The sidecar POSTs the event to the SDK server, which calls `onTransportMessage`. Whatever it returns decides what Kafka does next: `SUCCESS` → offset committed; `RETRY` → redelivered (with the backoff in `infra/dapr/components/resiliency.yaml`); `DROP` → straight to `dlq.<topic>`.

`src/common/events/event-bus.service.ts:159`

```ts
private async onTransportMessage(topic: string, transport: Transport, data: any): Promise<DaprPubSubStatusEnum> {
  const envelope = unwrap(data);
  const problems = assertEnvelope(envelope);
  if (problems.length) {
    this.logger.error(`dropping malformed event on ${topic}: ${problems.join(', ')}`, undefined, 'EventBus');
    this.metrics.eventDeliveriesTotal.inc({ topic, transport, status: 'dropped' });
    return DaprPubSubStatusEnum.DROP; // poison message → dlq.<topic>, never retried forever
  }
  const def = getDefinition(topic);
  if (def && envelope.version > def.version) {
    // A newer producer than this consumer understands: retry (a rolling deploy will catch up) rather than mis-handle.
    this.logger.warn(`event ${envelope.id} has version ${envelope.version} > supported ${def.version}`, 'EventBus');
    return DaprPubSubStatusEnum.RETRY;
  }
  try {
    await this.deliver(topic, envelope, transport);
    return DaprPubSubStatusEnum.SUCCESS;
  } catch (err) {
    this.logger.warn(`requesting retry for ${topic} (${envelope.id}): ${(err as Error).message}`, 'EventBus');
    return DaprPubSubStatusEnum.RETRY; // NOT acknowledged — the broker redelivers
  }
}
```


### Step 8 — fan out to the in-process consumers, each behind the Inbox
`deliver()` runs **every** consumer registered for that topic. Each is wrapped in the Inbox, so if consumer A succeeded and consumer B failed, a redelivery re-runs **only B**.

`src/common/events/event-bus.service.ts:102`

```ts
async deliver(topic: string, envelope: EventEnvelope, transport: Transport | 'local' = 'local'): Promise<'processed' | 'duplicate'> {
  const list = this.consumers.get(topic) ?? [];
  const failures: { consumer: string; error: Error }[] = [];
  let ran = 0;
  for (const c of list) {
    try {
      const r = await this.inbox.process(c.name, envelope.id, topic, () => c.handler(envelope as DomainEvent));
      if (r === 'processed') ran++;
    } catch (error) {
      if (error instanceof InboxBusyError) throw error; // another worker holds it → RETRY, not a handler failure
      failures.push({ consumer: c.name, error: error as Error });
      this.logger.error(`consumer "${c.name}" failed on ${topic} (${envelope.id}): ${(error as Error).message}`, undefined, 'EventBus');
    }
  }
  if (failures.length) {
    this.metrics.eventDeliveriesTotal.inc({ topic, transport, status: 'failed' });
    throw new ConsumerFailedError(failures);
  }
  const result = list.length > 0 && ran === 0 ? 'duplicate' : 'processed';
  this.metrics.eventDeliveriesTotal.inc({ topic, transport, status: result });
  return result;
}
```


`src/common/inbox/inbox.service.ts:32`

```ts
async process(consumer: string, eventId: string, topic: string, handler: () => Promise<void> | void): Promise<InboxResult> {
  const claimed = await this.claim(consumer, eventId, topic);
  if (claimed === 'duplicate') {
    this.metrics.inboxEventsTotal.inc({ consumer, result: 'duplicate' });
    return 'duplicate';
  }
  try {
    await handler();
  } catch (err) {
    await this.prisma.inboxEvent
      .update({ where: { eventId_consumer: { eventId, consumer } }, data: { status: 'FAILED', lockedUntil: null, lastError: String((err as Error).message).slice(0, 2000) } })
      .catch(() => undefined);
    this.metrics.inboxEventsTotal.inc({ consumer, result: 'failed' });
    throw err;
  }
  await this.prisma.inboxEvent.update({
    where: { eventId_consumer: { eventId, consumer } },
    data: { status: 'PROCESSED', processedAt: new Date(), lockedUntil: null, lastError: null },
  });
  this.metrics.inboxEventsTotal.inc({ consumer, result: 'processed' });
  return 'processed';
}
```


### Step 9 — where a consumer is registered (and what it does)
A consumer is just a `bus.subscribe(...)` call made while its module initialises. This one is the *event → background job* hand-off: it enqueues a BullMQ job whose id is derived from the event, so a duplicate event cannot create a second job, and if Redis is down it throws, which makes the event **retry** instead of being lost.

`src/common/queue/queue.module.ts:29`

```ts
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
```


The same event also has a second, independent consumer (`learning-snapshot-projector`, `src/projectors/learning-snapshot.projector.ts`). Neither knows the other exists.

### Step 10 — the job does the work; CPU-heavy steps run in a worker thread
`CertificateProcessor` (a BullMQ worker) does the I/O on the main thread and hands the CPU-bound PDF rendering to the pool of worker threads, so the HTTP/event loop is never blocked.

`src/common/queue/certificate.processor.ts:55`

```ts
let pdf: Buffer;
try {
  const bytes = await this.pool.run(
    'render-certificate-pdf',
    {
      studentName,
      courseTitle: enrollment.course.title,
      instructorName: [enrollment.course.creator.firstName, enrollment.course.creator.lastName].filter(Boolean).join(' '),
      completedOn: (enrollment.completedAt ?? new Date()).toISOString().slice(0, 10),
      code,
      lessonCount: lessons.length,
      totalMinutes: Math.round(lessons.reduce((a, l) => a + l.durationSeconds, 0) / 60),
    },
    { onProgress: (p) => void job.updateProgress(Math.round(p * 80)) },
  );
  pdf = Buffer.from(bytes);
} catch (err) {
  // a deterministic task bug will not fix itself on retry; crashes/timeouts (WorkerCrashed/Timeout) DO get retried
  if (err instanceof TaskFailedError) throw new UnrecoverableError(err.message);
  throw err;
}
```


### Step 11 — the work itself emits the next event
When the PDF is stored, the processor records the result **and** the next fact (`certificate.issued`) in one transaction. The loop starts again — but the catalog routes this one to **Redis Streams** because it is a low-latency UI update, not durable history.

`src/common/queue/certificate.processor.ts:93`

```ts
await this.prisma.$transaction([
  this.prisma.enrollment.update({
    where: { id: enrollment.id },
    data: { certificateIssuedAt: new Date(), certificateAssetId: assetId },
  }),
  this.prisma.outboxEvent.create({
    data: {
      aggregateType: 'Enrollment',
      aggregateId: enrollment.id,
      eventType: 'CertificateIssuedEvent',
      payload: { enrollmentId: enrollment.id, userId: enrollment.userId, courseId: enrollment.courseId, certificateCode: code },
      topic: 'certificate.issued',
      component: 'immediate',
      correlationId: job.data.correlationId ?? null,
      causationId: job.data.causationId ?? null,
    },
  }),
]);
```


### Step 12 — the Redis Streams leg and its consumer
Same relay, same SDK, different component (`pubsub.immediate`). The Redis consumer group is configured here (Dapr creates the group named after the app-id; the stream key is the topic name):

`infra/dapr/components/pubsub.immediate.yaml:11`

```yaml
  metadata:
    - name: redisHost
      value: redis:6379
    - name: redisPassword
      value: ""
    - name: consumerID
      value: "multihub-backend"
    # A message the app answers with RETRY (or never acks) is re-claimed from the stream's pending list
    # after processingTimeout, checked every redeliverInterval.
    - name: processingTimeout
      value: "15000"
    - name: redeliverInterval
      value: "5000"
    # Cap each stream (approximate MAXLEN) so the immediate channel cannot grow without bound.
    - name: maxLenApprox
      value: "10000"
    - name: maxRetries
      value: "3"
scopes:
  - multihub-backend

```


…and the consumer that turns it into a notification (`certificate.issued` → "Your certificate is ready"):

`src/projectors/notification-inbox.projector.ts:20`

```ts
this.bus.subscribe('certificate.issued', (e) => this.notify(e, 'COURSE_UPDATE', 'Your certificate is ready', 'Your certificate of completion has been issued — download it from My learning.'), { consumer: CONSUMERS.notifications });
```


---

## 3b. Redis Streams — producer → stream → consumer group → consumer

Redis Streams carries the **immediate, disposable** events: things the UI should hear about within milliseconds and that nobody needs to replay (`user.login`, `progress.updated`, `certificate.issued`, `notification.created`, `cache.invalidate`). Everything in §3 is identical — same outbox, same relay, same SDK, same Inbox — **only the transport differs, and that is a one-word decision in the catalog.**

### Producer
A Redis-bound event is produced exactly like a Kafka one: an `OutboxEvent` row in the business transaction. Here the login handler records that a user logged in (`component: 'immediate'` is only a legacy hint — the catalog decides):

`backend/src/modules/auth/commands/login-user.handler.ts:41`

```ts
  await tx.outboxEvent.create({
    data: {
      aggregateType: 'User',
      aggregateId: user.id,
      eventType: 'UserLoggedInEvent',
      payload: { userId: user.id, ip },
      topic: 'user.login',
      component: 'immediate',
    },
  });
});
```

`certificate.issued` is produced the same way by the certificate job (§3 step 11, `src/common/queue/certificate.processor.ts`).

### Catalog: this is where "Redis" is chosen
`redis(...)` vs `kafka(...)` is the whole routing decision. Redis events get `durability: 'ephemeral-low-latency'` and `ordering: 'none'`.

`backend/src/shared/events/event-catalog.ts:36`

```ts
function redis(name: string, owner: string, schema: PayloadSchema, consumers: string[] = [], publisher = owner): EventDefinition {
  return { name, version: 1, owner, publisher, transports: ['redis'], consumers, durability: 'ephemeral-low-latency', ordering: 'none', recovery: REDIS_RECOVERY, schema };
}
```
`backend/src/shared/events/event-catalog.ts:59`

```ts
redis('user.login', 'auth', { userId: 's', ip: 's' }),
```
`backend/src/shared/events/event-catalog.ts:84`

```ts
redis('certificate.issued', 'enrollment', { enrollmentId: 's', userId: 's', courseId: 's', certificateCode: 's' }, [CONSUMERS.notifications], 'jobs'),
```

### Relay → Dapr component `pubsub.immediate`
The relay asks the catalog for the transports (`transportsFor`), and the bus maps the transport name to the Dapr component (`redis` → `pubsub.immediate`). The publish code from §3 step 4 is reused unchanged.

`backend/src/shared/events/event-catalog.ts:98`

```ts
export function transportsFor(topic: string, legacyComponent?: string): Transport[] {
  const def = getDefinition(topic);
  if (def) return def.transports;
  return [legacyComponent === 'immediate' ? 'redis' : 'kafka'];
}
```

`backend/src/common/events/event-bus.service.ts:26`

```ts
const PUBSUB: Record<Transport, string> = { kafka: 'pubsub.durable', redis: 'pubsub.immediate' };
```

### The stream and its consumer group
Dapr's Redis component does the Redis work: it `XADD`s the event to a **stream whose key is the topic name** (e.g. `certificate.issued`, capped with `MAXLEN ~ maxLenApprox`), and the backend's sidecar reads it with `XREADGROUP` as **consumer group `multihub-backend`** (the `consumerID` below), acknowledging (`XACK`) only when the app answers `SUCCESS`. A message the app answers `RETRY` to — or never answers because the process died — stays in the group's *pending* list and is re-claimed after `processingTimeout`.

`infra/dapr/components/pubsub.immediate.yaml:11`

```yaml
  metadata:
    - name: redisHost
      value: redis:6379
    - name: redisPassword
      value: ""
    - name: consumerID
      value: "multihub-backend"
    # A message the app answers with RETRY (or never acks) is re-claimed from the stream's pending list
    # after processingTimeout, checked every redeliverInterval.
    - name: processingTimeout
      value: "15000"
    - name: redeliverInterval
      value: "5000"
    # Cap each stream (approximate MAXLEN) so the immediate channel cannot grow without bound.
    - name: maxLenApprox
      value: "10000"
    - name: maxRetries
      value: "3"
scopes:
  - multihub-backend
```

### Consumer
Registered with the same `bus.subscribe(...)` call as any Kafka consumer. At start-up `EventBusService.onApplicationBootstrap()` (§3 step 6) looks up `transportsFor('certificate.issued')` → `redis`, and subscribes the Dapr SDK server to the stream via `pubsub.immediate`. This consumer turns the event into a notification the user sees in the bell menu:

`backend/src/projectors/notification-inbox.projector.ts:20`

```ts
this.bus.subscribe('certificate.issued', (e) => this.notify(e, 'COURSE_UPDATE', 'Your certificate is ready', 'Your certificate of completion has been issued — download it from My learning.'), { consumer: CONSUMERS.notifications });
```

### Watch it live
```bash
docker compose exec redis redis-cli XLEN certificate.issued                       # entries in the stream
docker compose exec redis redis-cli XINFO GROUPS certificate.issued               # group "multihub-backend": consumers, pending, last-delivered-id
docker compose exec redis redis-cli XINFO CONSUMERS certificate.issued multihub-backend
docker compose exec redis redis-cli XPENDING certificate.issued multihub-backend  # delivered but NOT acked yet (retrying / stuck)
docker compose exec redis redis-cli XREVRANGE certificate.issued + - COUNT 3      # the last 3 events (the envelope JSON)
```
RedisInsight (http://localhost:5540 → add `redis:6379`) shows the same under **Streams**; Grafana's *Redis streams* panel (`redis_stream_length`, pending) comes from the redis-exporter.

### Kafka vs Redis Streams in this project
| | Kafka (`pubsub.durable`) | Redis Streams (`pubsub.immediate`) |
| --- | --- | --- |
| Used for | Business facts: payments, enrollments, course changes, file lifecycle | Disposable, fast UI updates |
| Consumer group | `multihub-backend-group` (config `consumerGroup`) | `multihub-backend` (config `consumerID`) |
| Retention | Kafka log retention — **replayable** | Capped stream (`maxLenApprox` 10 000) — **no replay** |
| Ordering | Per aggregate id (partition key) | None promised |
| Un-acked messages | Redelivered with backoff, then `dlq.<topic>` | Re-claimed after `processingTimeout`, then `dlq.<topic>` stream |
| Choose it when | Losing it would be a bug | Losing it would only mean a UI refresh |

### Honest note: published, but nobody listens (yet)
These events are produced and delivered to their transport, but no in-process consumer subscribes today, so the backend does not even subscribe the topic. They are there as an audit/replay stream (Kafka) or as hooks for the UI (Redis):

| Event | Transport |
| --- | --- |
| `user.promoted` | Kafka |
| `user.login` | Redis Streams |
| `progress.updated` | Redis Streams |
| `payment.checkout.created` | Kafka |
| `file.uploaded` | Kafka |
| `file.deleted` | Kafka |
| `notification.created` | Redis Streams |
| `cache.invalidate` | Redis Streams |

Adding a listener later is the recipe in §6 — no broker change needed.

---

## 4. "Where do the consumer groups listen?" — how to see it live

| Question | Command / place |
| --- | --- |
| Which Kafka consumer groups exist, and what is their lag? | Kafka UI → http://localhost:8090 → **Consumers**; or `docker compose exec kafka /opt/kafka/bin/kafka-consumer-groups.sh --bootstrap-server kafka:9092 --describe --group multihub-backend-group` |
| Did the backend subscribe? | `docker compose logs backend \| grep "Dapr SDK server listening"` → `subscribed to N topic(s)` |
| Does the sidecar see the subscriptions? | `docker compose logs backend-dapr \| grep -i subscri` |
| Redis Streams groups + pending (unacked) entries | RedisInsight → http://localhost:5540, or `docker compose exec redis redis-cli XINFO GROUPS certificate.issued` and `XPENDING certificate.issued multihub-backend` |
| Which in-process consumers processed an event? | `SELECT consumer, status, count(*) FROM "InboxEvent" GROUP BY 1,2;` |
| Which events are stuck / waiting to be published? | `SELECT topic, count(*), min("timestamp") FROM "OutboxEvent" WHERE published=false GROUP BY 1;` |
| Failures that exhausted retries | `SELECT * FROM "DeadLetterEvent" ORDER BY "createdAt" DESC;` and the `dlq.*` topics in Kafka UI |
| Queues and jobs | Bull Board → http://localhost:3050 |
| Everything on one board | Grafana → *MultiHub Events & Jobs* → http://localhost:3300 |

**Why only one Kafka consumer group?** All modules run inside one process with one Dapr app-id, and a Dapr app has one subscription per topic. The independence you would normally get from separate groups is provided *inside* the app by the Inbox (separate idempotency + retry per consumer name). If you later split a module into its own deployable (its own app-id), it automatically gets its own group and reads the same topic independently.

---

## 5. What happens when things go wrong

| Failure | What you will see |
| --- | --- |
| Kafka / sidecar down when a request happens | The request still succeeds (the outbox row is committed). The row stays `published=false`, `retryCount` grows, `nextAttemptAt` backs off; it is published when the broker returns. After 8 failures → `DeadLetterEvent`. |
| A consumer throws | `deliver()` throws → callback answers `RETRY` → Kafka redelivers with backoff → only the failed consumer re-runs (others are `PROCESSED` in the Inbox) → after the retry budget the message lands on `dlq.<topic>` and in `DeadLetterEvent`. |
| The same event arrives twice | Inbox sees `PROCESSED` → handler is **not** run (`multihub_inbox_events_total{result="duplicate"}` increases). |
| A malformed message | `onTransportMessage` returns `DROP` → straight to the DLQ; never retried forever. |
| Redis (BullMQ) is down when the enqueue consumer runs | `enqueue` throws → `RETRY` → the event is redelivered later; nothing is lost. |

---

## 6. Recipe — add a new event and a consumer

1. **Catalog** — add one line to `backend/src/shared/events/event-catalog.ts`: name, owner, schema, transport (`kafka(...)` for durable facts, `redis(...)` for disposable UI updates) and the consumer names that will listen. Add the consumer name to `CONSUMERS`.
2. **Producer** — in the same transaction as your state change:
   ```ts
   await tx.outboxEvent.create({ data: {
     aggregateType: 'Invoice', aggregateId: invoice.id, eventType: 'InvoicePaidEvent',
     payload: { invoiceId: invoice.id, amountCents },     // must match the catalog schema
     topic: 'invoice.paid', component: 'durable',        // `component` is only a legacy hint; the catalog decides the transport
   } });
   ```
3. **Consumer** — in a provider that implements `OnModuleInit`:
   ```ts
   this.bus.subscribe('invoice.paid', (event) => this.handle(event), { consumer: CONSUMERS.invoiceMailer });
   ```
   The handler must be **safe to run twice** (upsert, deterministic ids, or check-then-act in a transaction).
4. **Docs + tests** — run `npm run docs:events` (regenerates the catalog doc and the "Who listens?" table) and `npm run test:events`: the contract test fails if a topic is used but not catalogued, or if the declared consumers differ from the real `bus.subscribe` calls.

No broker configuration changes are needed: the backend subscribes to every topic that has a consumer at start-up.

---

## 7. FAQ

**Where is "the producer"?** Wherever an `outboxEvent.create` appears (grep for `topic:`). It is part of the business transaction, not a separate service.

**Where is "the consumer"?** Wherever `bus.subscribe(` appears. The generated table in EVENT_CATALOG.md lists each one with its file and line.

**Why an outbox instead of publishing directly?** A direct publish after the DB commit can be lost (crash in between) or can publish an event for a rolled-back transaction. The outbox makes "state changed" and "event will be published" a single atomic fact.

**Why Dapr?** The code talks to *component names* (`pubsub.durable`, `pubsub.immediate`); Kafka vs Redis is configuration in `infra/dapr/components`, and retries, dead-lettering and metrics come from the sidecar.

**Is this exactly-once?** No. Delivery is at-least-once everywhere; the Inbox + idempotent handlers make the *effect* happen once per consumer. See EVENT_ARCHITECTURE.md §3 for the exact guarantees and limits.
