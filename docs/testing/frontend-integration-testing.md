# Frontend integration testing (Jest + RTL + MSW)

Several **real** modules together — real Redux store, real RTK Query, real components — with HTTP served by [MSW](https://mswjs.io). Files: `src/**/__tests__/*.integration.test.tsx`.

## What is covered
| Test | Proves |
| --- | --- |
| `auth/login-form` | RHF + class-validator validation, login mutation, session storage, role-based redirect, unsafe `?next=` ignored, server / network errors |
| `courses/course-management-table` | creator table: columns, derived status/approval/publication, Preview/Manage/View links, status-dependent actions, filter, search, pagination, Unpublish → cache refetch, empty/error states |
| `creator/creator-dashboard` | stats + three tabs, `?tab=` routing with `router.replace` (no reload), each tab's content, access gate |
| `creator/new-course-uploads` | thumbnail picked **before** the draft exists → `POST /api/courses` then `POST …/thumbnail` → open saved course |
| `lessons/lesson-editor` | editor is inline (no `dialog`), video section visible, link validation, save → upload order, non-video rejected, remove uploaded video |
| `sections/curriculum-builder` | Add/Edit lesson expands in place, one editor at a time, cancel restores the row |
| `player/course-player` | preview mode (banner, unpublished lessons flagged, **no progress UI**, never calls learner endpoints, 403 shown) and learn mode (progress saved) |
| `cart/`, `wishlist/` dropdowns | first 3 items, "Show more" → full page, remove with optimistic update, empty state, badge |
| `navigation/dashboard-shell` | header AND sidebar for every role; admins/super admins get *Teaching* + *Administration*; no footer in dashboards; active tabbed item |
| `admin/admin-courses-tab` | review queue and **All courses** both previewable |

## Configuration
Project **integration**: environment `jest-fixed-jsdom` (jsdom + Node `fetch`/`Request`/`Response`, required by MSW 2), `jest.msw.setup.ts` starts the server with **`onUnhandledRequest: 'error'`**. Default handlers (`src/mocks/handlers/common.handlers.ts`) cover the header's background calls; override per test with `server.use(http.get(...))`.
`renderWithProviders` (`shared/test-utils/render.tsx`) creates a fresh store per test and can place a signed-in user in it.

## Run
`cd frontend && npm run test:integration`

## Mistakes to avoid
* Mocking child components — defeats the purpose.
* Forgetting `await findBy…` for state that appears after a request.
* jsdom never fires `loadedmetadata`: give lessons an explicit duration instead of relying on auto-detection.
