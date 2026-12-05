# Backend unit testing (Jest)

## Purpose
Verify single units of backend logic — services, handlers, validators, utilities — with **every collaborator faked**.
Fast (whole suite in seconds), deterministic, no Postgres/Redis/Kafka/network.

## What to test / not to test
| Test | Do not test |
| --- | --- |
| business rules, edge cases, failures, retry/backoff maths | that Prisma/BullMQ/Dapr themselves work (that is integration) |
| event contracts, inbox idempotency, outbox relay decisions | HTTP status codes and DTO validation (that is API) |
| storage validation, file rules, PDF structure, vector similarity | anything needing a real database |

## Structure (actual)
```text
backend/test/unit/
  auth/google-link.spec.ts                 GoogleLinkHandler
  courses/readiness.spec.ts                evaluateReadiness, video-url, courseData
  events/{contracts,event-bus,inbox,outbox-relay}.spec.ts
  jobs/{pdf,worker-pool}.spec.ts + fixtures/test-worker.ts
  recommendation/{dictionary,similarity.service}.spec.ts   (moved from src/)
  storage/storage.spec.ts
backend/test/helpers/fake-prisma.ts        in-memory Prisma stand-in (only the calls the code under test uses)
```

## Configuration
`backend/test/config/jest-unit.config.ts` extends `jest-base.ts`:
`testMatch: test/unit/**/*.spec.ts`, ts-jest with `isolatedModules` (type errors are caught by `npm run typecheck`),
`setup-env.ts` pins `NODE_ENV=test`, `DAPR_ENABLED=false` and removes Google credentials from the environment.
Reports: `reports/junit/unit.xml`, `coverage/unit/`.

## Dependencies
`jest`, `ts-jest`, `@types/jest`, `jest-junit` (all devDependencies of `backend/package.json`).

## Example (from the code base)
`test/unit/events/contracts.spec.ts` fails if any event in `src/` is missing from the catalog or if a catalog
consumer list differs from the real `bus.subscribe` calls — i.e. it keeps `docs/EVENT_CATALOG.md` honest.

```ts
it('every declared consumer matches an actual bus.subscribe', () => {
  for (const d of EVENT_CATALOG)
    expect({ topic: d.name, subscribers: subscribed.get(d.name) ?? 0 }).toEqual({ topic: d.name, subscribers: d.consumers.length });
});
```

## Run
```bash
cd backend && npm run test:unit
npx jest --config ./test/config/jest-unit.config.ts test/unit/events   # one folder
```

## Infrastructure
None.

## Best practices / common mistakes
* Arrange–Act–Assert; one behaviour per `it`.
* Fake time (`jest.useFakeTimers`) instead of sleeping.
* Don't import `fake-prisma` into API or integration tests that should hit real components.
* Mistake: a test that `return`s early when a service is missing — that is a silent pass. Unit tests never need services; integration tests must fail loudly.
