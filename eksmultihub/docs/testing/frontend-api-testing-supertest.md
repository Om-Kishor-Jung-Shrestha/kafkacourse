# Frontend API testing (Jest + MSW) — and why there is no Supertest here

Supertest tests an HTTP **server**; the frontend (Next.js) exposes no endpoints of its own (only a `/api/:path*` rewrite to Kong in `next.config.ts`). Supertest API tests live in the **backend** (`backend/test/api`). The frontend's API layer is RTK Query on `baseApi`, tested against MSW in the **node** environment.

## Files (`*-api.test.ts` → Jest project **api**)
* `infrastructure/api/__tests__/base-api.test.ts` — `Authorization: Bearer` only when signed in; network failure → `FETCH_ERROR` → *"Cannot reach the server…"* (the message seen when Kong was down); validation arrays; **silent refresh** (401 → refresh → retry), refresh rejected → session cleared + redirect to `/login?next=…`; a wrong-password 401 from `/login` does **not** trigger a refresh.
* `features/courses/__tests__/course-api.test.ts` — search query building, null-body normalisation, reject body, unpublish = `PATCH /archive`, admin status filter.

## Run
`cd frontend && npm run test:api`

Contract with the real server is proven by backend Supertest tests and the Playwright suite.
