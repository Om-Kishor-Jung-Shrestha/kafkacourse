# Start here — run everything and verify it passes

Requirements: Docker Engine + Compose v2 (running), ~8 GB RAM, free ports 80, 3000, 3001, 8000, 5433, 8025. Run all commands from this `multihub/` folder.

## 1. First time only
```bash
chmod +x scripts/*.sh backend/*.sh frontend/*.sh     # zip tools sometimes drop the executable bit
cp .env.example .env                                 # Google / Stripe / AWS can stay blank (mock modes)
docker builder prune -af                             # clears old root-owned npm build caches
```

## 2. Start the stack (fresh, so every config file is picked up)
```bash
docker compose down
docker compose up --build -d --wait
```
Re-run `docker compose up -d --force-recreate kong` whenever `infra/kong/declarative/kong.yml` changes: Kong reads it only at start-up and `test.sh` never restarts a running stack.

## 3. Run every suite
```bash
./scripts/test.sh all
```
Expected summary: every line `PASSED` (backend-unit, backend-api, backend-integration, frontend-unit, frontend-integration, frontend-api, events, backend-quality, frontend-quality, e2e).

Individual suites:
```bash
./scripts/test.sh backend-unit backend-api backend-integration
./scripts/test.sh frontend-unit frontend-integration frontend-api
./scripts/test.sh events quality
./scripts/test.sh e2e
```
Run E2E three times to prove it is not flaky: `cd frontend && E2E_WORKERS=4 npm run test:e2e -- --repeat-each=3 --retries=0`.

## 4. Without Docker wrapper (optional)
```bash
cd backend  && npm install && npx prisma generate && npm run typecheck && npm run lint && npm run test:unit && npm run test:api
cd ../frontend && npm install && npm run typecheck && npm run lint && npm test
```
(There is no `package-lock.json`, so use `npm install`, not `npm ci`.)

## 5. If something fails — known causes
| Symptom | Cause / fix |
|---|---|
| `Permission denied` on a script | `chmod +x scripts/*.sh backend/*.sh frontend/*.sh` |
| `npm ci` EUSAGE | no lockfile → `npm install` |
| Docker build `EACCES /tmp/npm-cache` | `docker builder prune -af` (dev/test images now use fresh cache ids) |
| E2E `Cannot reach the server` | a custom header on a browser request was rejected by Kong CORS; only Node-side API calls send `x-test-support-token` now |
| E2E `API rate limit exceeded` / 429 from register, login, test-support | old Kong limit (200/min) still running → `docker compose up -d --force-recreate kong` (now 3000/min) |
| E2E 429 with `Too many requests. Try again in N seconds` | the backend's own limiter; the `request` fixture bypasses it with the test token only when `E2E_TEST_SUPPORT=true` and `NODE_ENV!=production`. `rate-limit.spec.ts` intentionally triggers it |
| `strict mode violation` | a label matched two fields: scope the locator or use `{ exact: true }` |
| Seeded course not on `/courses` page 1 | E2E runs add published courses; specs filter with `?q=` |
| `Review` column / index errors | `docker compose exec backend npx prisma db push` |

More detail: `docs/VERIFY.md` (checklist), `docs/SECRETS_AND_DEPLOYMENT.md` (AWS Secrets Manager + IAM), `docs/testing/`.

## E2E first-try reliability (v3)

- `frontend/tests/e2e/global-setup.ts` requests every app route once before the tests start. The stack serves the Next.js **dev** server, which compiles a route the first time it is hit; with parallel workers that compile used to land inside a test's 10 s window, so a different login / "Create draft" / Preview click appeared stuck on each run. Look for `[e2e warm-up] N/N routes compiled` at the top of the E2E output.
- `reviews.spec.ts` uses `{ name: 'Next', exact: true }`: the Next.js dev-tools button ("Open Next.js Dev Tools") also matched `Next`, which was a deterministic failure.

## E2E on a normal laptop (v4)

- Measured: with 3 parallel browsers the whole stack starved the machine; pages took 3-5x longer and a *different* test timed out each run (login, enrollment, tabs, reviews, cart…). E2E now defaults to **1 worker** (deterministic, about 8-10 min), `video` off, 90 s per test, 20 s per assertion, 1 retry (a retried-then-passed test is shown as "flaky", never hidden).
- Faster machine: `E2E_WORKERS=3 ./scripts/test.sh e2e`.
- CI/CD is intentionally not included yet (it will be Jenkins). When you add the E2E stage, make it non-blocking so a failure is reported but does not fail the build, e.g. in a declarative Jenkinsfile:

```groovy
stage('E2E') {
  steps {
    catchError(buildResult: 'UNSTABLE', stageResult: 'UNSTABLE') { sh './scripts/test.sh e2e' }
  }
  post { always { archiveArtifacts artifacts: 'frontend/tests/e2e/artifacts/**', allowEmptyArchive: true } }
}
```

## If E2E passes alone but fails inside `./scripts/test.sh all` (v5)

Seen once: all 10 `reviews.spec.ts` tests failed with `thumbnail failed: 500` after the other suites had built many images, while the same E2E suite passed on its own minutes earlier. Only the file upload failed (DB calls were fine), which points to the host (full disk / uploads folder), not the test. `test.sh e2e` now (a) warns when `/` or the uploads folder has < 2 GB free, and (b) after a failed run prints the backend's error lines + `df` and saves them to `frontend/tests/e2e/artifacts/backend-errors.log` before the stack is stopped. Quick checks:

```bash
df -h / /opt/multihub/uploads        # Avail should be several GB
ls -ld /opt/multihub/uploads         # owner should be uid 1000
docker system df                     # reclaim with: docker system prune -af && docker builder prune -af
```
