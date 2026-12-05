# Frontend unit & component testing (Jest + React Testing Library)

The frontend is **Next.js 15 / React 19**; there are no NestJS controllers to test. Unit tests cover pure functions, hooks, slices and single components.

## Where tests live
Colocated: `src/<area>/__tests__/<name>.test.ts(x)` (no `.integration.` / `-api.` in the name).

| Area | Tests |
| --- | --- |
| `shared/lib` | `format`, `files`, `utils` (`cn`), `Match` validator |
| `shared/components/ui` | `Table` / `Button` primitives |
| `store` | slices (`auth`, `ui`, `checkout`), store isolation |
| `infrastructure/api` | `api-error` message mapping, `api-url` (`assetUrl` incl. `blob:` previews) |
| `features/auth` | password rules, `safeNext`, `LoginSchema` / `RegisterSchema` (class-validator) |
| `features/courses` | `course-status` (status/approval/publication derivation), `course-table` (filter, paginate), `catalog-filters`, `CourseCard` |
| `features/creator` | `parseCreatorTab`, `UploadField` |
| `features/lessons` | `draftFor` / `validateVideoFile` / `initialVideoMode`, `LessonSchema` |
| `features/navigation` | `menuFor` per role (admin/superadmin keep creator items), `isMenuItemActive`, `isDashboardPath`, `AppChrome` (header on dashboards) |
| `features/admin` | `parseAdminTab` |

## Configuration
`jest.config.ts` → project **unit**: `next/jest` (SWC), `jest-environment-jsdom`, `jest.setup.ts` (jest-dom, `URL.createObjectURL` stub), alias `@/` → `src/`, `NEXT_PUBLIC_API_URL=http://api.test` (`jest.env.ts`).

## Guidelines
* Query by role / label; avoid test-ids (the few that exist mark landmarks such as `lesson-editor`).
* Mock only boundaries: `next/navigation`, other features' hooks (`jest.mock('@/features/wishlist', …)`).
* `jest.mock` factories may only reference variables prefixed `mock`.

## Run
`cd frontend && npm run test:unit`
