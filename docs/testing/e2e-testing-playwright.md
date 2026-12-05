# End-to-end testing (Playwright)

Real browser, real UI, real backend (frontend → Kong → backend → Postgres). Lives in **`frontend/tests/e2e`** (as specified in `frontendfolderstructure.md`) as its **own npm package** (`package.json`, `playwright.config.ts`, `Dockerfile`). It is deliberately *not* part of the frontend's dependency tree: Next 15 declares an optional peer on `@playwright/test`, and sharing one `package.json` made `npm install` fail with `ERESOLVE` whenever the registry moved past the pin.

## Specs
| File | Journeys |
| --- | --- |
| `auth.spec.ts` | login form, success per role, wrong password, protected redirect, logout, **API gateway reachable** |
| `dashboard-shell.spec.ts` | header (search, account menu) **and** sidebar on learner and admin dashboards |
| `courses.spec.ts` | browse, detail, search, thumbnail staged before the draft exists |
| `enrollment.spec.ts` | free-course enrollment (fresh user), signed-out redirect |
| `creator-studio.spec.ts` | tabs switch with **no reload**; "My courses" table (status/approval/actions); **Preview** opens the player in preview mode; **inline** lesson editor (no dialog); backend preview authorization 401 / 403 / 200 |
| `admin-console.spec.ts` | admin finds another creator's draft under *All courses* and previews it; admin & super admin sidebars keep creator features |
| `set-password.spec.ts` | Google-only account sees **Set password** (no current-password field), then logs in with the new password and still has Google; API 400/401/409 rules; email accounts keep **Change password** |
| `reviews.spec.ts` | eligible learner reviews and the average/count update; unentitled learner is blocked in the UI and by the API; edit/delete own review |
| `rate-limit.spec.ts` | OTP and login floods are answered with 429 + `Retry-After` (runs WITHOUT the test token on purpose) |
| `header-dropdowns.spec.ts` | cart dropdown: 3 items, "Show more", remove |

Helpers: `helpers/auth-helper.ts` (seeded accounts, `registerFreshLearner`, `loginViaUi`), `helpers/api-helper.ts` (`apiLogin`, `createDraftCourse`, `addSectionWithLesson`), `fixtures/test-fixtures.ts` (`learnerPage`, `freshLearnerPage`, `creatorPage`, `adminPage`). Tests that mutate data create their **own** course/user.

## Configuration
Headless Chromium; trace / screenshot / video retained on failure; reporters list + HTML (`playwright-report/`) + JUnit (`reports/junit/e2e.xml`); `forbidOnly` and 1 retry on `CI`. Role/label selectors, no sleeps. Env: `E2E_BASE_URL` (default `http://localhost`), `E2E_API_URL` (`http://localhost:8000`), `E2E_PASSWORD`.

## Running
```bash
docker compose up --build -d            # repo root; wait for Kong + backend (seeds on start)

# A) from the frontend folder (delegates to tests/e2e)
cd frontend && npm run install:browsers  # once: installs tests/e2e deps + Chromium
npm run test:e2e                         # also :headed, :ui, :report

# B) in a container, nothing installed locally
./scripts/test.sh e2e
```
Reports: `frontend/tests/e2e/playwright-report/` (HTML) and `frontend/tests/e2e/reports/junit/e2e.xml`.
If the stack is not running every test fails with a connection error — report it as **blocked**, not as a product failure.
