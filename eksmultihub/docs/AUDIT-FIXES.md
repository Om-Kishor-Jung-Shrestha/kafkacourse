# Audit of the local run (erros.md) — what was wrong, what changed

## 1. `docker compose up` — frontend unhealthy (`GET / 500`), frontend-nginx never started
**Cause.** `./frontend` is bind-mounted and `/app/node_modules` is a *named volume* that is filled once and never refreshed.
The backend and test containers had a "re-install when package.json changes" entrypoint; the frontend dev container did not,
so it ran with stale/missing packages (and a stale/host-owned `.next`) → every request 500 → healthcheck fails → nginx waits forever.
**Fix.** `frontend/Dockerfile.dev` + new `frontend/docker-dev-entrypoint.sh` (hash-based dependency sync, clears `.next` when Next
changes), `.next` moved to a named volume, healthcheck uses `127.0.0.1` with a longer `start_period`.
**If it still 500s:** `docker compose logs frontend | head -80` shows the first stack trace; `docker compose down` then
`docker volume rm multihub_frontend_node_modules multihub_frontend_next` and `docker compose up --build`.

## 2. `EACCES` on `package-lock.json` / `dist/tsconfig.tsbuildinfo`
**Cause.** Containers run as root on bind mounts and wrote `package-lock.json` and `dist/` into your checkout.
**Fix.** Containers no longer write the lockfile (`--no-package-lock`), `dist/` and `.next/` live in named volumes, and
`npm run typecheck` is now `tsc --noEmit --incremental false` (never writes). Run **once**: `./scripts/fix-permissions.sh`.

## 3. Lint
Backend: 4 errors (`no-regex-spaces` in `scripts/gen-event-docs.ts`) + 10 warnings (unused imports/vars, useless `eslint-disable`).
Frontend: 25 warnings (unused imports/vars, 3 hook-dependency warnings, 2 unused-expression warnings, `<img>` suppressions that
were on the wrong line, 2 anonymous default exports). All fixed in code — `npm run lint` should report 0 problems.

## 4. Frontend `npm run typecheck` — 7 errors
Optional fields used as required: `StatusBadge` (now accepts `undefined`), `averageRating`/`level` in the cart, `notification.type`,
and a `LessonDraft | null` narrowing in the curriculum builder.

## 5. Frontend integration + api tests — 28 suites "failed to run"
**Cause.** msw 2 pulls in ESM-only packages (`rettime`, …); `next/jest` always ignores `node_modules`, so Jest choked on `import`.
**Fix.** `jest.config.ts` now overrides `transformIgnorePatterns` on the resolved config. Unit tests also no longer print the
"`fetch` is not available" warning (`jest.env.ts`).

## 6. Not code bugs (commands, not fixes)
* **Backend integration test**: needs its isolated DB first → `npm run test:infra:up`, then `npm run test:integration`
  (or `docker compose -f docker-compose.test.yml run --rm backend-integration` from the repo root).
* **`playwright: not found`**: e2e has its own deps → `npm run install:browsers`, start the stack, then `npm run test:e2e`.
  `npm run test:e2e` now prints exactly this instead of a shell error.
* **`npm run security:audit`** (backend 56 / frontend 2): dependency versions must be resolved against your registry, so they
  could not be bumped offline. Run in each folder, re-run the tests, commit the lockfile:
  `npm audit fix` (safe ones: multer, uuid, prisma/effect/deepmerge-ts, knex instrumentation) and review `npm audit fix --force`
  for nodemailer (major bump) and the OpenTelemetry packages. Frontend: `postcss` inside Next — upgrade `next` within 15.x/16.x.
* **Log noise** in compose output: `/metrics` scrapes and healthchecks are no longer logged by the backend, and redis-exporter no longer
  logs `no such key` for streams that don't exist yet.

## Not verified here
This sandbox has no network, so `npm install`, `jest`, `eslint`, `docker compose` could not be run. Every edited file was
syntax-checked and the compose file/shell scripts parsed, but please run the checklist below.
```
./scripts/fix-permissions.sh
(cd backend  && npm install && npm run lint && npm run typecheck && npm run test:unit && npm run test:api)
(cd frontend && npm install && npm run lint && npm run typecheck && npm test)
docker compose down && docker compose up --build -d --wait
```

---

## Round 2 (after your test run)

**Result of your run:** backend lint, typecheck, unit (175) and api (60) tests pass; frontend lint 0 errors and typecheck clean; Docker
`backend-unit`, `backend-api`, `backend-integration`, `frontend-unit` pass. Remaining failures were the same in Docker and locally:

| Failure | Cause | Fix |
|---|---|---|
| 17 frontend integration suites: `WritableStream is not defined` | msw 2 needs WHATWG streams + `BroadcastChannel` at import; jsdom lacks them | `jest.env.ts` copies the missing ones from Node (`node:stream/web`, `worker_threads`) |
| `base-api.test` "refresh rejected clears session" | a settled refresh promise was kept alive by a `setTimeout`, so the next 401 reused a stale `true` | `refresh-session.ts` drops the promise as soon as it settles; `base-api.ts` retries when the token already changed |
| `navigation-api.test` expected `+` for spaces | `encodeURIComponent` produces `%20` (equally valid) | test asserts the decoded `q` instead of one encoding |
| 5 lint warnings `media-has-caption` | the rule is not enabled, so the disable comments were unused | removed |

## Storage settings: AWS S3 / Cloudinary "unclickable"
The button was disabled whenever the backend reported the provider as *not configured* — i.e. one of
`AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_REGION, AWS_S3_BUCKET` (or the three `CLOUDINARY_*`) was empty **inside the container**.
* Secrets are **backend only**. The frontend never needs them. Docker: put them in the file named exactly `.env` next to `docker-compose.yml`
  (a copy named `…docker.md` is ignored). *(Corrected in round 3: `backend/.env` is now also read — see below.)*
* Compose reads `.env` only when a container is **created**. After editing run `docker compose up -d --force-recreate backend`.
* The button is now always clickable: for an unconfigured provider it opens a panel listing exactly which variables are missing, the steps,
  and a Re-check button. `./scripts/check-env.sh` prints which variables the running container sees (set / EMPTY, never values).
* `STORAGE_STRATEGY` (used in your .env) is now honoured as well as `STORAGE_PROVIDER`.


---

## Round 3

### `npm install` → `EACCES: permission denied, mkdir '…/node_modules/@aws-sdk'` (backend and frontend)
Not a package problem. `docker compose up` mounts named volumes at `node_modules`, `dist` and `.next` *inside* the bind-mounted
`./backend` and `./frontend`; Docker creates those mount points on your disk as **root-owned** folders, so a host `npm install` cannot write
to them. Fix (once per checkout, and again if it ever recurs):
```bash
./scripts/fix-permissions.sh        # stops the stack, chowns the checkout to you, removes disposable build dirs
(cd backend  && npm install && npm run lint && npm run typecheck && npm test)
(cd frontend && npm install && npm run lint && npm run typecheck && npm test)
```
Manual equivalent: `docker compose down && sudo chown -R "$USER:$USER" . && rm -rf backend/dist frontend/.next`.

### Storage still "not configured" (`did not receive AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_S3_BUCKET`)
Only the three secrets are missing; the region has a default. So the backend container received **empty** values. Two real causes found:
1. Compose only reads a file named exactly **`.env`** in the folder you run `docker compose` from. The project was re-extracted into a new folder
   (`multihub-audited-v2/multihub`); a new folder has no `.env` (your secrets exist only as the `…docker.md` copy). Copy it:
   `cp "<your secrets file>" .env` (in the same folder as `docker-compose.yml`), then `docker compose up -d --force-recreate backend`.
2. The backend contained **no dotenv loader at all**, so `backend/.env` was never read — not by Docker, not by `npm run start:dev`.
   `src/config/env.ts` now fills any variable that is missing **or empty** from `backend/.env` (real non-empty environment values still win;
   skipped under Jest). So either file works.
Verify without exposing secrets: `./scripts/check-env.sh` (set / EMPTY per variable), then press **Re-check** in Admin → Storage.

### Frontend integration — the last 5 suites (7 tests)
| Test | Cause | Fix |
|---|---|---|
| new-course-uploads (2) `AggregateError` | Node's own `URL.createObjectURL` exists in the integration environment but throws for jsdom `File`s, so the `if (!URL.createObjectURL)` stub never ran | `jest.setup.ts` always stubs it |
| course-player preview (2) "multiple role=status" | the page has other `status` regions | tests address the Preview banner itself |
| dashboard-shell account menu | header menu and sidebar both have a "Dashboard" link | test scopes to the header (`banner`) |
| cart / wishlist "remove" (2) | the fake server's GET always returned both rows, so the post-DELETE refetch brought the row back | fake server is now stateful |

---

## Round 4

**Docker tests: all 6 suites now pass** (backend unit 175 / api 60 / integration 13, frontend unit 262 / integration 82 / api 34).
Backend local `npm install && lint && typecheck && test` also passes.

### Local `npm test` (frontend): 15 suites / 48 tests failing, Docker passing
All the same error: `RequestInit: Expected signal ("AbortSignal {}") to be an instance of AbortSignal`. Locally you run **Node 24**; the Docker image
and `.nvmrc` use **Node 22**. Node 24's `fetch` rejects jsdom's `AbortSignal` (RTK Query creates one per request), so every request failed,
data never loaded, and the tests timed out / found empty lists. Fix: new `jest.environment.cjs` (jest-fixed-jsdom + Node's own
`AbortController`/`AbortSignal`), used by the integration project. (Alternative that needs no code: `nvm install 22 && nvm use 22`.)

### Storage "Not configured" — new diagnostic
`./scripts/check-env.sh` checks the whole chain and prints only set / EMPTY: the `.env` file → variables exported in your shell (they override
`.env`) → what `docker compose` resolves → whether the running container was created from this folder → what the container actually holds.
`./scripts/setup-env.sh "<secrets file>"` creates `./.env` from your secrets file (strips CRLF/trailing spaces), recreates the backend and runs the check.

---

## Round 5 — `frontend-nginx` unhealthy
Every other container (including `frontend`, `backend`, `kong`) was healthy. The nginx healthcheck was `wget --spider http://localhost:80/`:
busybox `wget` (nginx:alpine) resolves `localhost` to `::1` first and does not fall back to IPv4, while nginx only listened on IPv4 (`listen 80;`)
→ "connection refused" forever. It also proxied the check through to Next.js, so a slow first compile could fail it too.
Fix: nginx now listens on `[::]:80` as well, serves its own `/nginx-health`, and the healthcheck uses `127.0.0.1` + that endpoint.
Apply: `docker compose up -d --force-recreate frontend-nginx` (config files are bind-mounted, so no rebuild is needed).

---

## Round 6 — storage secrets never reaching the backend (definitive fix)
`check-env.sh` showed the keys present in `.env` yet EMPTY in `docker compose config` and inside the container: Compose was *not reading*
`.env`, and `"${AWS_ACCESS_KEY_ID:-}"` in `environment:` silently turned "not read" into an empty string. (A common cause on Ubuntu:
**snap-packaged Docker cannot read hidden dot-files in your home folder**; the script now detects it.)
Fix: the backend service now loads `./multihub.env` and `./.env` directly via `env_file:` (optional, later wins), and the storage
variables were removed from `environment:` so nothing can overwrite them with an empty string. `env.ts` also treats empty values as unset.
Use: `./scripts/setup-env.sh "<your secrets file>"` → creates `multihub.env` + `.env`, recreates the backend, verifies.


---

## Round 7 — Stripe real payments + settings loading that cannot silently fail
**Settings files (backend `env_file:`, later wins):** `infra/env/defaults.env` → `./.env` → `./multihub.env` → `/opt/environments/multihub/.env`.
Everything user-configurable (Stripe, AWS, Cloudinary, SMTP, Google, URLs) now reaches the container straight from these files — Compose's own
`${VAR}` interpolation is no longer involved, so "Compose did not read .env" can no longer turn into empty values. The host-wide file is the one a CI/CD
server will provide later; no compose change will be needed then. `backend/docker-entrypoint.sh` fills sane defaults when a value is blank
(`SMTP_HOST=` -> mailhog, `FRONTEND_URL=` -> http://localhost, ...).

**Stripe:** with `STRIPE_SECRET_KEY=sk_test_...` checkout redirects to Stripe's hosted page. The order is confirmed (a) when the buyer returns —
`POST /api/payments/orders/:id/confirm` asks Stripe server-to-server whether the session is paid (owner-only, idempotent) — and (b) by the signed webhook
when `STRIPE_WEBHOOK_SECRET` is set. The webhook now fulfils only when `payment_status === 'paid'` (delayed methods no longer enroll early) and handles
`checkout.session.async_payment_succeeded/failed`. The backend logs `Payments: TEST (Stripe test mode)` / `LIVE` / `MOCK` at start-up.
New tests: backend `test/unit/payment/confirm-order.spec.ts` (7 cases), frontend `payment-api.test.ts` (confirmOrder).

---

## Round 8 — `./scripts/test.sh all` runs the entire suite
`all` = backend unit + api + integration, frontend unit + integration + api, real-broker `events`, `quality` (lint · tsc · build — blocking; prettier and
npm audit are reported but non-blocking) and browser `e2e` (the app is started automatically if it is down and stopped again afterwards; `KEEP_APP_UP=1` keeps it).
`fast` = the old `all`. Unknown targets now fail immediately (they used to print "ALL GREEN"); duplicates run once.


---

## Round 9 — E2E fixed + every container runs non-root (no more `fix-permissions`)

### E2E: 32 of 40 tests failed with ONE cause
`getByLabel('Password')` matched both the password field and the "Show password" toggle button (Playwright strict-mode violation) inside the shared
login helper, so every test that signs in failed. Fixed with `{ exact: true }`. Specs now sign in through the API and pre-seed the session (fallback: the real
login form), saving ~2 s per test; `auth.spec.ts` still exercises the real form. Playwright's output now lives in ONE folder (`frontend/tests/e2e/artifacts/`),
because Playwright wipes its output folders on start, which fails with EBUSY when a folder is itself a Docker mount point (the `ENOENT … .playwright-artifacts` noise).
The 727 MB download was the Playwright base image (Chromium + Firefox + WebKit + system libraries): pulled once, then cached by Docker.

### Non-root, least-privilege Docker
* Test, backend-dev and frontend-dev images run as the image's non-root `node` user; E2E as a non-root user. Test images remap that user to YOUR uid/gid
  (`scripts/test.sh` exports `HOST_UID/HOST_GID`), so reports written into your checkout are yours.
* Root cause of the old `EACCES`: named volumes were mounted at `node_modules` / `dist` / `.next` INSIDE bind-mounted project folders, which makes Docker create
  those folders on your disk as root. Now `node_modules`, `dist`, `.next` exist only inside images/volumes; containers mount only `src/` (and a few config files)
  READ-ONLY, plus one writable reports/artifacts folder. Host-side `npm install`, `npm run lint`, `npm test` are never affected.
* All app/test containers: `cap_drop: [ALL]`, `no-new-privileges`. The uploads folder is prepared by a tiny one-shot `storage-init` container (busybox, no network,
  read-only root fs, only CHOWN/FOWNER/DAC_OVERRIDE) that creates it and hands it to uid 1000, then exits — the application containers never need root.
* Dependencies are baked into images; after changing `package.json` run `docker compose up -d --build` (test.sh always rebuilds, which is instant when nothing changed).
* Volumes were renamed (`backend_build`, `frontend_cache`) so a stale root-owned volume from an older version can never be reused.
* `scripts/fix-permissions.sh` is kept, but is now only a one-time cleanup of leftovers from older versions.
