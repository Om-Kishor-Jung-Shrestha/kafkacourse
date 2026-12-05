# MultiHub testing architecture

Three **independent** test projects. Each has its own configuration, dependencies and npm scripts; nothing is shared.

| Project | Location | Stack | Proves |
| --- | --- | --- | --- |
| Backend | `backend/` | NestJS + Jest + Supertest | business logic, DB/Redis behaviour, HTTP contract |
| Frontend | `frontend/` | **Next.js (App Router) + React** — Jest + React Testing Library + MSW | UI logic, components, the API client |
| E2E | `frontend/tests/e2e/` | Playwright | complete user journeys in a real browser against the running stack |

> **The frontend is Next.js, not NestJS.** `testsuites.md` described it as NestJS but also said to inspect the real architecture.
> It has no controllers or HTTP endpoints of its own (only a `/api/*` rewrite to Kong in `next.config.ts`), so there are no
> Supertest tests for it; its "API tests" cover the API client (`src/lib/api.ts`) with MSW, following `frontendfolderstructure.md`.

## Test pyramid and what lives where

| Level | Backend | Frontend | Needs infrastructure? |
| --- | --- | --- | --- |
| Unit | `backend/test/unit/**/*.spec.ts` | `src/**/__tests__/*.test.ts(x)` — functions, hooks, single components | No |
| Integration | `backend/test/integration/**/*.spec.ts` (real Postgres + Redis) | `src/**/__tests__/*.integration.test.tsx` — several real modules, HTTP via MSW | Backend: **yes** (Docker). Frontend: no |
| API | `backend/test/api/*.api-spec.ts` (Supertest, real HTTP pipeline, stubbed infra) | `src/**/__tests__/*-api.test.ts` — RTK Query requests/errors/refresh vs MSW | No |
| E2E | — | `frontend/tests/e2e/*.spec.ts` (Playwright) | Whole stack running |

Frontend tests sit **next to the code they test** (`features/<x>/__tests__`); Jest tells the three kinds apart by file name (see `frontend/jest.config.ts`).

## Directory map

```text
backend/test/{unit,integration,api,config,helpers}      jest-{unit,integration,api}.config.ts · docker-compose.test.yml
frontend/
  src/features/*/__tests__/ · src/shared/**/__tests__/ · src/store/__tests__/ · src/infrastructure/api/__tests__/
  src/mocks/{handlers,server.ts,browser.ts}  src/shared/test-utils/render.tsx
  jest.config.ts (projects: unit | integration | api) · jest.setup.ts · jest.msw.setup.ts · jest.env.ts
  tests/e2e/{*.spec.ts,fixtures,helpers,playwright.config.ts,package.json,Dockerfile}   ← own npm package
docs/testing/
```

## Command cheat-sheet

```bash
# Backend (from backend/)
npm install && npx prisma generate                 # first time; commit package-lock.json
npm run lint && npm run format:check && npm run typecheck
npm run test:unit && npm run test:api
npm run test:infra:up && npm run test:integration ; npm run test:infra:down
npm run build && npm audit

# Frontend (from frontend/)
npm install                                         # first time; commit package-lock.json
npm run lint && npm run format:check && npm run typecheck
npm run test:unit && npm run test:integration && npm run test:api
npm run build && npm audit

# E2E (from frontend/) — stack must be running: `docker compose up --build` from the repo root
npm run install:browsers && npm run test:e2e      # delegates to frontend/tests/e2e (own package)
```

## Run every suite in its own container (no local installs)

`docker-compose.test.yml` (repo root) defines one **separate container per suite**, independent of the application stack. The integration suite gets its own throw-away Postgres + Redis (RAM-backed, no published ports — never the dev databases).

| Service | Runs | Needs |
| --- | --- | --- |
| `backend-unit` | `npm run test:unit` | nothing |
| `backend-api` | `npm run test:api` (Supertest) | nothing |
| `backend-integration` | `npm run test:integration` | auto-starts `postgres-test` + `redis-test` |
| `events` (`./scripts/test.sh events`) | **real brokers**: Dapr SDK → sidecar → Kafka + Redis Streams (`test/dapr`) | its own stack: `kafka-test` + `redis-test` + `daprd-test` (started automatically) |
| `backend-quality` | lint · prettier · tsc · `nest build` · `npm audit` | nothing |
| `frontend-unit` / `-integration` / `-api` | Jest projects | nothing |
| `frontend-quality` | lint · prettier · tsc · `next build` · `npm audit` | nothing |
| `e2e` | Playwright (official image, host network) | the app stack running: `docker compose up --build -d` |

```bash
# one suite
docker compose -f docker-compose.test.yml run --rm backend-unit
docker compose -f docker-compose.test.yml run --rm frontend-integration
docker compose -f docker-compose.test.yml run --rm e2e

# or the wrapper: builds, runs, and prints a PASSED / FAILED / BLOCKED summary (non-zero exit if anything failed)
./scripts/test.sh backend-unit backend-api
./scripts/test.sh backend frontend          # groups; `all` = every Jest suite
./scripts/test.sh events                    # real Kafka + Redis Streams through a real Dapr sidecar (own stack)
./scripts/test.sh quality                   # lint / format / typecheck / build / audit in containers
./scripts/test.sh e2e
./scripts/test.sh clean                     # remove test containers + their node_modules volumes
```

* Source is bind-mounted (`./backend`, `./frontend`), so edit → re-run needs **no rebuild**; dependencies live in the containers' own `node_modules` volumes.
* Changed `package.json`? Rebuild and reset the volumes: `./scripts/test.sh clean` then run again.
* Reports land in the repo (`backend/reports`, `frontend/reports`, `frontend/tests/e2e/playwright-report`).
* `e2e` uses the host network so `localhost:80` (frontend) and `localhost:8000` (Kong) mean what they mean in your browser; its image (`frontend/tests/e2e/Dockerfile`) is pinned to Playwright **1.52.0**, matching `@playwright/test` in `frontend/tests/e2e/package.json` — a separate package, so it can never conflict with Next's peer range.
* `BLOCKED` in the summary = the container could not build/start (e.g. Docker daemon, no network for `npm install`); it is never shown as a pass.

## Rules that apply everywhere

* A failing test returns a non-zero exit code. A suite that matches no files **fails** (`passWithNoTests: false`).
* A test whose infrastructure is missing **fails as `BLOCKED`**; it is never reported as passed or silently skipped.
* Each category has its own Jest project/config and match pattern, so `npm run test:unit` can never run integration or API files.
* Tests never touch dev/prod data: backend integration uses a dedicated database whose name must contain `test`; frontend tests only talk to the fake host `http://api.test`, and an unmocked request **fails** the test (`onUnhandledRequest: 'error'`).
* Reports: `reports/junit/*.xml`, `coverage/**/lcov.info`, `frontend/tests/e2e/playwright-report/`.

## Documents

* Backend: [unit](backend-unit-testing.md) · [integration](backend-integration-testing.md) · [API / Supertest](backend-api-testing-supertest.md) · [events: Dapr / Kafka / Redis](backend-events-testing.md)
* Frontend: [unit](frontend-unit-testing.md) · [integration](frontend-integration-testing.md) · [API](frontend-api-testing-supertest.md)
* [E2E / Playwright](e2e-testing-playwright.md) · [Quality gates](quality-gates.md)
* Architecture: [../FRONTEND_ARCHITECTURE.md](../FRONTEND_ARCHITECTURE.md)
