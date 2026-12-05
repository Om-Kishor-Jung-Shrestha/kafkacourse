# Quality gates

Every stage is a separate command that exits non-zero on failure. No CI/CD pipeline is implemented yet; this is the sequence one would call.

## Backend (`cd backend`)
| # | Command | Gate |
| --- | --- | --- |
| 1 | `npm ci` | reproducible install (needs a committed `package-lock.json` — run `npm install` once and commit it) |
| 2 | `npm run lint` | ESLint (`eslint.config.mjs`) |
| 3 | `npm run format:check` | Prettier (`.prettierrc.json`) |
| 4 | `npm run typecheck` | `tsc --noEmit` (src + tests + scripts) |
| 5 | `npm run test:unit` | Jest unit |
| 6 | `npm run test:integration` | Jest + real Postgres/Redis (`npm run test:infra:up` first) |
| 7 | `npm run test:api` | Jest + Supertest |
| 8 | `npm run build` | `nest build` (uses `tsconfig.build.json`, src only) |
| 9 | `npm run security:audit` | production dependencies, **high/critical** only (`npm audit --omit=dev --audit-level=high`). `npm run security:audit:full` = everything, incl. dev tooling and moderate |

## Frontend (`cd frontend`)
`npm ci` → `npm run lint` → `npm run format:check` → `npm run typecheck` → `npm run test:unit` → `npm run test:integration` → `npm run test:api` → `npm run build` → `npm run security:audit`  (these three are Jest projects: `jest --selectProjects unit|integration|api`).

## Full-application E2E
Start the stack (`docker compose up --build -d`), then `cd frontend && npm run test:e2e`.

## Interpreting results
| State | Meaning | Reported as |
| --- | --- | --- |
| exit 0 | ran and passed | passed |
| exit ≠ 0 with assertion output | product/test failure | **failed** |
| `BLOCKED: … not reachable` | required service absent | **blocked** (not passed) |
| `✖ Dependencies are not installed` | `npm ci/install` not run | **blocked** |

## One-time prerequisites (this repository)
1. `npm install` in `backend/` and `frontend/` → commit both `package-lock.json` files. (If `frontend` runs in Docker, recreate the `frontend_node_modules` volume — see `docs/FRONTEND_ARCHITECTURE.md`.)
2. `cd backend && npx prisma generate`.
3. `npm run format` in `backend/` and `frontend/` once, and commit — the existing code predates Prettier, so `format:check` fails until then.
4. Review ESLint output once; rules were set permissively (`any` allowed, noisy rules as warnings) so the first run is actionable rather than overwhelming.

Reports for a future "publish reports" stage: `reports/junit/*.xml`, `coverage/**/lcov.info`, `frontend/tests/e2e/playwright-report/`.

## Running the gates in containers
`./scripts/test.sh quality` runs the lint / format / typecheck / build / audit chain for backend and frontend in their own containers; `./scripts/test.sh all` runs every Jest suite; `./scripts/test.sh e2e` runs Playwright against the running stack. See [README → Run every suite in its own container](README.md).

## Dependency audit — what the gate means
* **Gate** = no *high/critical* findings in **production** dependencies. Dev tooling (Prisma CLI, Nest CLI, Jest…) never ships, so it is reported by `security:audit:full` but does not fail the gate.
* Backend: `bcrypt` was upgraded to **v6**, which removes the `node-pre-gyp → tar` chain (the *critical* node-tar advisories). Remaining *moderate* findings (`glob`/`minimatch`/`rimraf` via `gaxios` ← OpenTelemetry's GCP resource detector) and the dev-only Prisma-CLI ones (`effect`, `deepmerge-ts` via `@prisma/config`) are fixed upstream by newer majors: upgrade deliberately (`npm i -D prisma@latest && npm i @prisma/client@latest`, read the Prisma major-upgrade notes, run all suites) rather than with `npm audit fix --force`.
* **Node version**: the toolchain wants Node **≥ 22.22.3** or **≥ 24.15** (`@nestjs/schematics` declares it). Older Node only prints `EBADENGINE` warnings, but use the version in `.nvmrc` (`nvm use`) to avoid them. Docker images already use Node 22.
