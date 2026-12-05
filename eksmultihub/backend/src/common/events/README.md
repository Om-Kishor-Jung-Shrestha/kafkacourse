# Events — start here

* **Producers** write an `OutboxEvent` row inside their DB transaction (grep `topic:`). They never call consumers.
* **`outbox/outbox-relay.service.ts`** publishes those rows through **`events/event-bus.service.ts`** (official Dapr SDK) to Kafka or Redis Streams — which one is decided by the catalog in `shared/events/event-catalog.ts`.
* The **Kafka consumer group is the Dapr sidecar** (`infra/dapr/components/pubsub.durable.yaml`); it pushes each message to the Dapr SDK server inside the backend (`DAPR_APP_PORT`), which calls `EventBusService.onTransportMessage`.
* **Consumers** are `bus.subscribe(topic, handler, { consumer: 'name' })` calls — each runs behind `inbox/inbox.service.ts` (idempotent, retried independently).

Full walkthrough with the real code: `docs/EVENT_FLOW_WALKTHROUGH.md` · who listens to what: `docs/EVENT_CATALOG.md` · guarantees: `docs/EVENT_ARCHITECTURE.md`.
