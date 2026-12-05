# Frontend architecture

Implements `frontendfolderstructure.md`: **Next.js 15 (App Router) · TypeScript · Redux Toolkit + RTK Query · React Hook Form + class-validator · Tailwind · shadcn/ui-style primitives · Jest/RTL/MSW · Playwright**.

## Layout

```text
frontend/
├── src/
│   ├── app/                    routes ONLY — thin composition, no business logic
│   │   ├── (auth)/{login,register,auth/callback}/page.tsx
│   │   ├── (dashboard)/        signed-in shell (layout → DashboardShell)
│   │   │   ├── dashboard · my-courses · recommendations · purchases · profile · notifications
│   │   │   ├── creator/{dashboard,coupons,courses/new,courses/[id]/manage}
│   │   │   └── admin · superadmin
│   │   ├── courses · cart · wishlist · checkout · learn/[enrollmentId] · preview/[courseId] · certificate · verify · receipt · teach
│   │   ├── layout.tsx · providers.tsx · globals.css
│   ├── features/<feature>/     api/ components/ hooks/ schemas/ types/ utils/ services/ __tests__/ index.ts
│   │   auth · users · courses · creator · sections · lessons · enrollments · progress · player
│   │   cart · wishlist · payments · notifications · certificates · reviews · coupons · payouts · analytics · admin · navigation
│   ├── store/                  index.ts (makeStore) · hooks.ts · provider.tsx · slices/{ui,auth,checkout}.slice.ts
│   ├── infrastructure/api/     base-api.ts (RTK Query + auth/refresh) · api-tags.ts · api-error.ts · api-url.ts · upload.ts · token-storage.ts
│   ├── shared/                 components/{ui,layout,feedback} · hooks · lib · constants · types · test-utils
│   └── mocks/                  handlers/ · server.ts (Jest) · browser.ts (dev worker)
├── tests/e2e/                  Playwright — its OWN npm package (package.json, playwright.config.ts, specs, fixtures, helpers, Dockerfile)
├── jest.config.ts · jest.setup.ts · jest.msw.setup.ts · jest.env.ts · eslint.config.mjs · components.json · .env.example
```

## Rules the code follows

| Rule | How |
| --- | --- |
| **Server state = RTK Query** | Every feature injects endpoints into the single `baseApi`; tags (`api-tags.ts`) drive cache invalidation (creating a course refreshes "My courses" automatically). |
| **Client state = Redux slices** | Only what needs sharing: signed-in user (`auth`), applied coupon (`checkout`), mobile menus (`ui`). Everything else is local `useState`. |
| **Forms = React Hook Form + class-validator** | `features/*/schemas/*.schema.ts` are decorated classes; `classValidatorResolver` enforces them (login, register, lesson). |
| **One HTTP exception** | `infrastructure/api/upload.ts` uses XHR because `fetch` cannot report upload progress. After an upload, `useRefreshCourse()` invalidates the RTK cache. |
| **Features talk through their barrel** | Cross-feature imports use `@/features/<x>` (its `index.ts`); inside a feature, relative paths. `shared/` and `infrastructure/` never import from `features/`. |
| **Routes are thin** | `app/**/page.tsx` renders one feature component (plus `Suspense` where `useSearchParams` is used). |
| **Auth** | Bearer JWT in browser storage (the API issues tokens, not cookies); `baseApi` adds the header and performs one silent refresh on 401. `AuthBootstrap` mirrors storage into the `auth` slice and **resets the RTK cache when the user changes**, so one person's cart is never shown to the next. |

## Status words (courses)

The backend has one `CourseStatus`. The product's extra words are *derived* (`features/courses/utils/course-status.ts`), not stored twice:

| Backend | Status | Approval | Publication |
| --- | --- | --- | --- |
| DRAFT | Draft | Not submitted | Not published |
| PENDING_REVIEW | Pending approval | Pending | Not published |
| PUBLISHED | Published | Approved | Published |
| REJECTED | Rejected | Rejected | Not published |
| ARCHIVED | Unpublished | Approved | Unpublished |

## Course player and preview (one player)

`features/player/components/course-player.tsx` renders **both**:

| | Learner | Preview |
| --- | --- | --- |
| Route | `/learn/[enrollmentId]` | `/preview/[courseId]` |
| API | `GET /api/enrollments/:id/learn` | `GET /api/courses/:id/player` |
| Authorised by | an active enrollment owned by the caller | course ownership, or `ADMIN` / `SUPERADMIN` |
| Progress / certificate | saved | **never** recorded |
| Unpublished lessons | hidden | shown, flagged |

Authorization is enforced by the **backend** (`modules/course/course-access.ts`, 403 otherwise); the UI only hides buttons. Both endpoints build their response with the same `presentPlayerCourse` mapper, which signs the video/resource URLs. Students keep exactly the previous enrollment/purchase rules.

## Creator Studio

* `/creator/dashboard` — headline stats + tabs **General Courses / Sales / Payouts** (`?tab=`, client-side navigation). General Courses is a filterable, paginated table with Preview / Manage / View / Submit / Unpublish.
* Course workspace → **Video Content** tab: intro video + curriculum. Adding or editing a lesson **expands inline** (`features/lessons/components/lesson-editor.tsx`); there is no dialog. The thumbnail and intro video can be chosen before the draft exists and are uploaded automatically when it is created.
* Admin / super admin keep every creator feature (sidebar group *Teaching*) and add *Administration*; the admin **Courses** tab lists *all* courses with Preview.

## Commands

```bash
npm run dev | build | start
npm run lint | format:check | typecheck
npm run test:unit | test:integration | test:api | test:coverage     # jest --selectProjects …
npm run install:browsers                                             # once: installs tests/e2e deps + Chromium
npm run test:e2e | test:e2e:headed | test:e2e:ui | test:e2e:report   # Playwright (stack must be running)
```

> **Docker note.** `frontend/node_modules` lives in the named volume `frontend_node_modules`. After pulling dependency changes recreate it, otherwise the container keeps the old packages:
> `docker compose down && docker volume rm $(docker volume ls -q | grep frontend_node_modules) && docker compose up --build`.

## Folder conventions inside a feature
`api/` (RTK Query endpoints) · `components/` · `hooks/` (stateful logic, wraps queries + toasts) · `schemas/` (class-validator DTOs for forms / inputs) · `types/` · `utils/` (pure functions, unit-tested) · `__tests__/`.
A folder exists only when the feature has something real for it — e.g. `cart`, `wishlist`, `enrollments`, `payouts` and `analytics` have **no `schemas/`** because they have no form or user input to validate.
Pure rules live in `utils/` and are shared by the UI and its tests (course status derivation, cart totals, enrollment filters, player navigation, coupon status, review statistics…); validation lives in `schemas/` and is applied with `firstError(Schema, input)` (shared/lib/validators) or `classValidatorResolver` (React Hook Form).

## Why Playwright is a separate package
`tests/e2e` has its own `package.json`. Next 15 declares an *optional peer* on `@playwright/test`; if Playwright sits in the frontend's own `package.json`, npm must find one version that satisfies both the pin and Next's range, and breaks with `ERESOLVE` whenever the registry moves past the pin. Kept out of the frontend dependency tree, the two can never conflict, the app's install stays small, and the Docker image for E2E (`tests/e2e/Dockerfile`, Playwright **1.52.0**) is the only place the version has to match. The frontend's `tsc`, ESLint and Jest all ignore `tests/e2e`.
