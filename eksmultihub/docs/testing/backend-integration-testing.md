# Backend integration testing (Jest + real PostgreSQL / Redis)

## Purpose
Verify real interactions that fakes cannot prove: raw SQL, transactions, BullMQ against Redis, the full
outbox → relay → bus → inbox → queue → worker → processor flow.

## Structure (actual)
```text
backend/test/integration/
  database/outbox.spec.ts   raw `FOR UPDATE SKIP LOCKED` claim query, leases, concurrent relays, transactional rollback — real PostgreSQL
  queues/queues.spec.ts     BullMQ: deterministic job id de-dup, retry/backoff, final failure, graceful shutdown, hand-off failure — real Redis
  events/e2e-flow.spec.ts   enrollment.completed → job → PDF in worker thread → certificate.issued, duplicates change nothing — real Redis
  modules/                  (empty on purpose — add cross-module tests when needed)
```

## Infrastructure (isolated, never the dev stack)
`backend/docker-compose.test.yml`:

| Service | Host port | Notes |
| --- | --- | --- |
| `postgres-test` | **5434** (dev uses 5433) | database `multihub_test`, RAM-backed (tmpfs) |
| `redis-test` | **6390** (dev uses 6380) | no persistence |

```bash
cd backend
npm run test:infra:up        # docker compose -f docker-compose.test.yml up -d --wait
npm run test:integration
npm run test:infra:down      # discards all data
```
Override with `TEST_DATABASE_URL`, `TEST_REDIS_HOST`, `TEST_REDIS_PORT`.

## Safety
* `test/config/global-setup-integration.js` **refuses to run** unless the database name contains `test`, then checks Postgres is reachable and runs `prisma db push` against it.
* `database/outbox.spec.ts` re-checks `current_database()` before touching any row.
* Redis tests use `flushdb` on the dedicated test instance only.

## Blocked vs passed
If Postgres or Redis is unreachable the run **fails** with `BLOCKED: … is not reachable …`. It is never counted as a pass.
(Before this change two tests silently `return`ed when Redis was missing — they were reported green without running.)

## Configuration
`jest-integration.config.ts`: `testMatch: test/integration/**/*.spec.ts`, `maxWorkers: 1` (shared infra), 40 s timeout,
`forceExit` (BullMQ sockets), `globalSetup`, JUnit `reports/junit/integration.xml`.

## Best practices
* Isolate data: clear the tables you use in `beforeEach`; never rely on test order.
* Prefer asserting on database state over log output.
* Mistake: pointing `TEST_DATABASE_URL` at the dev database — blocked by the name check, but don't try.
