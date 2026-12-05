# Verify everything — checklist

Nothing below was executed by the author's sandbox (no npm registry, no Docker daemon). Run it on a machine with Docker and tell me the first failure.

## 0. One-time prerequisites
- [ ] Docker Engine + Compose v2 running (`docker info`), ~8 GB RAM free, ports 80, 3000, 3001, 8000, 5433, 8025 free
- [ ] Node 22 (`backend/.nvmrc`) if you run suites outside Docker
- [ ] From the repo root: `cp .env.example .env` (Google/Stripe/AWS may stay blank — mock modes are used)
- [ ] Apply the schema change (Review.updatedAt + 2 indexes). The stack uses `prisma db push` on start, so `docker compose up --build` does it; for an existing DB: `docker compose exec backend npx prisma db push`

> **Changed `infra/kong/declarative/kong.yml`?** Kong reads it only at start-up. `test.sh e2e` never touches an app that is already running, so first run `docker compose up -d --force-recreate kong` (or `docker compose down` and `up` again), otherwise the OLD gateway limits stay active.

## 1. Everything, in containers (recommended, no local installs)
```bash
./scripts/test.sh all          # backend unit+api+integration, frontend unit+integration+api, events, quality (lint·tsc·build), E2E
```
Expected: every line `PASSED`. Any `BLOCKED` = environment problem (Docker/build), not a test result.

Faster loops:
```bash
./scripts/test.sh fast         # no events / quality / E2E
./scripts/test.sh backend-unit backend-api
./scripts/test.sh frontend-unit frontend-integration
./scripts/test.sh quality      # lint + typecheck + build — catches any type error in the new code
./scripts/test.sh e2e          # starts the stack if it is down
```

## 2. Without the wrapper
```bash
cd backend  && npm install && npx prisma generate && npm run typecheck && npm run lint && npm run test:unit && npm run test:api
cd frontend && npm install && npm run typecheck && npm run lint && npm test
# E2E (stack must be up: `docker compose up --build -d --wait` from the root)
cd frontend && npm run install:browsers && npm run test:e2e
E2E_WORKERS=1 npm run test:e2e -- --repeat-each=3 --retries=0   # stability: 3×, serial
```
`npm run test:e2e -- --retries=0` shows true first-attempt results (CI config allows 1 retry).

## 3. Feature-specific checks
| Area | Command | Pass means |
|---|---|---|
| Reviews | `cd backend && npx jest --config ./test/config/jest-unit.config.ts test/unit/reviews` and `npx jest --config ./test/config/jest-api.config.ts reviews` | eligibility, ownership, duplicates (incl. concurrent), aggregates, paging |
| Set password | `… jest-unit … password.handler` · `… jest-api … auth` · E2E `npx playwright test set-password` (in `frontend/tests/e2e`) | Set vs Change flow enforced by backend and UI |
| Rate limiting | `… jest-unit … rate-limit` · `… jest-api … rate-limit` · E2E `npx playwright test rate-limit` | 429 + `Retry-After`; per-user/IP counters; test-token bypass only outside production |
| AWS secrets | `… jest-unit … deploy/aws-secrets-loader` | success, fallback, AccessDenied, malformed JSON, missing keys, no value leakage |
| Docker policy | `… jest-unit … deploy/dockerfile` · `cd frontend && npx jest dockerfile` | final stage non-root, no secrets baked in |

## 4. Docker non-root (needs a daemon)
```bash
scripts/verify-non-root.sh                  # builds both production images; fails on UID 0
docker compose exec backend id -u           # running dev stack: not 0
```

## 5. AWS Secrets Manager (on the deploy host / any machine with AWS CLI + credentials)
```bash
export AWS_REGION=<region> AWS_SECRET_ID=<name-or-arn>
cd backend && npm run secrets:check         # validates, writes nothing, prints source + key COUNT only
npm run secrets:load && docker compose up -d
```
Unset `AWS_SECRET_ID` → the local `.env` workflow is used (exit 0). See `docs/SECRETS_AND_DEPLOYMENT.md` for the IAM policy and failure table.

## 6. Manual smoke (5 minutes)
- [ ] Register with Google (or use the test-support user), open Profile → Password: you see **Set password**; set one; the tab becomes **Change password**; log out and log in with email + password; "Continue with Google" still works
- [ ] Enroll in a course, open it, leave a review; average and count update; edit and delete it; a non-enrolled account sees "Enroll in this course to leave a review"
- [ ] `for i in $(seq 25); do curl -s -o /dev/null -w "%{http_code} " -X POST localhost:8000/api/auth/login -H 'content-type: application/json' -d '{"email":"x@y.co","password":"WrongPass1"}'; done` ends in `429`

## 7. Operator actions
- [ ] Rotate any AWS credential that was ever pasted into chat/tickets/the reference text files
- [ ] Create the secret (flat JSON), attach the least-privilege IAM policy to the EC2 role (`secretsmanager:GetSecretValue` on that ARN; `kms:Decrypt` on the key if CMK)
- [ ] Production: set `NODE_ENV=production`, `E2E_TEST_SUPPORT=false`, `TRUST_PROXY_HOPS` = number of proxies in front of the API
- [ ] Rate limits are per backend process; with N replicas the effective limit is N× — move the store to Redis if you need exact cluster limits
