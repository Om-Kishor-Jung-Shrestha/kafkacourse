# Backend event-driven testing (Dapr SDK · Kafka · Redis Streams)

The event path is: **producer** → Outbox (same DB transaction) → relay → `EventBusService.publish` → **Dapr SDK** (`DaprClient`) → Dapr sidecar → **Kafka** (`pubsub.durable`) / **Redis Streams** (`pubsub.immediate`) → sidecar → `DaprServer` subscription → **Inbox** → **consumer**. Locations of every piece are *generated from the source* (`cd backend && npm run docs:events` — re-run after adding a producer/consumer): [../EVENT_CATALOG.md](../EVENT_CATALOG.md) §2–§7 and the generated block in [../EVENT_ARCHITECTURE.md](../EVENT_ARCHITECTURE.md).

Four layers of tests, from cheapest to most realistic:

| Layer | File(s) | Runs in | Proves |
| --- | --- | --- | --- |
| **Architecture rules** | `test/unit/events/architecture.spec.ts` | `backend-unit` | only the Outbox relay publishes (no dual writes); only `EventBusService` imports the Dapr SDK; every catalog event has a producer (reserved ones allow-listed); no ad-hoc topics |
| **Contracts** | `test/unit/events/contracts.spec.ts` | `backend-unit` | declared consumers == real `bus.subscribe` calls (so the generated consumer tables cannot drift); every outbox topic is catalogued; payload schemas; versioning + envelope |
| **Dapr adapter (mocked SDK)** | `test/unit/events/event-bus-dapr.spec.ts` | `backend-unit` | Kafka → `pubsub.durable`, Redis → `pubsub.immediate`; publish metadata (`partitionKey`, `cloudevent.id/type`); failed publish rejects (Outbox retries); one `subscribeWithOptions` per topic **and** per `dlq.<topic>` on the catalog transport only; ack contract `SUCCESS` / `RETRY` / `DROP`; CloudEvent unwrapping; Inbox idempotency; dead-letter persistence; sidecar health probe |
| **Health endpoint** | `test/unit/events/event-health.spec.ts`, `test/api/event-health.api-spec.ts` | `backend-unit`, `backend-api` | `GET /api/health/events`: 200 ok / 200 degraded (stale outbox, dead letters) / **503 down** (sidecar or SDK server unavailable) |
| **Real brokers** | `test/dapr/dapr-kafka-redis.spec.ts` | `events` stack | the production path end to end on real Kafka + Redis Streams through a real sidecar: delivery exactly once, retry after consumer failure, poison message → `dlq.<topic>` → persisted dead letter |

## Run the real-broker suite

```bash
./scripts/test.sh events
# = docker compose -f docker-compose.test.yml up --abort-on-container-exit --exit-code-from backend-dapr-e2e backend-dapr-e2e
```

It starts its own throw-away stack — `kafka-test` (KRaft), `redis-test`, `daprd-test` (same Dapr components and resiliency policy as production, mounted from `infra/dapr`) and the test container — and tears it down afterwards. `up` is used instead of `run` because the sidecar must reach the SDK server **by the test container's service name**, which `docker compose run` does not register. A sidecar that never becomes healthy fails the run as `BLOCKED`.

Without Docker (against your own sidecar): set `DAPR_HOST`, `DAPR_HTTP_PORT`, `DAPR_APP_PORT` and run `npm run test:dapr` in `backend/`.

## Operating the event system

* `GET /api/health/events` (public, read-only) — sidecar reachability, SDK-server state, registered subscriptions, outbox backlog age and dead-letter count. **503 = events are not flowing.**
* Metrics: `multihub_event_deliveries_total`, `multihub_dead_letter_events_total`, Dapr publish duration histogram (Prometheus/Grafana).
* Inspect brokers: Kafka UI → Consumers (`http://localhost:8090`), RedisInsight → Streams (`http://localhost:5540`).
