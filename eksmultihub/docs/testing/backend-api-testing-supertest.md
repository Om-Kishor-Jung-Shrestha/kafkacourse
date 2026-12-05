# Backend API testing (Jest + Supertest)

## Purpose
Drive the **real NestJS HTTP pipeline** — routing, guards, `ValidationPipe`, exception filter, serialisation — through
Supertest, with infrastructure-backed providers stubbed. No database, Redis or Kafka needed.

## Structure (actual)
```text
backend/test/api/
  helpers/create-api-app.ts    boots Test.createTestingModule(controller) + JwtModule, applies the SAME global pipes/filter as src/main.ts,
                               returns { app, tokenFor(role, id) } (signs real JWTs with the test secret)
  auth.api-spec.ts             /api/auth: register, login, refresh, otp, google/status, me
  courses.api-spec.ts          /api/courses (pagination/filtering), :slug, POST (401/403/400/201), admin moderation
  enrollments.api-spec.ts      /api/enrollments: every route 401 without token, enroll, 409, me, lesson complete
```
File suffix is `.api-spec.ts` so the unit/integration `testMatch` patterns can never pick them up.

## What is covered
Authentication (missing/invalid/valid bearer), authorization (`RolesGuard`: STUDENT→403, CREATOR ok, SUPERADMIN bypass),
request validation (400s, `forbidNonWhitelisted` blocks mass-assignment such as `role`), status codes, response shape
(the password hash and `googleId` are never returned), error propagation (handler `NotFoundException` → 404 JSON), pagination coercion and limits.

## Example
```ts
it('403 for a plain student', async () => {
  const res = await request(app.getHttpServer()).post('/api/courses')
    .set('Authorization', `Bearer ${tokenFor('STUDENT')}`).send({ title: 'Modern React' }).expect(403);
  expect(createHandler.execute).not.toHaveBeenCalled();
});
```

## Adding a controller
```ts
({ app, tokenFor } = await createApiApp(MyController, [[MyHandler, { execute: jest.fn() }], [PrismaService, {}]]));
```
Provide a stub for **every** constructor dependency of the controller; Nest tells you which one is missing.

## Run
`cd backend && npm run test:api` (config `test/config/jest-api.config.ts`, report `reports/junit/api.xml`).

## Dependencies
`supertest`, `@types/supertest`, `@nestjs/testing`, `jest`, `ts-jest`.

## Not covered here
Real SQL behaviour (integration) and uploads (`multer` routes — add a Supertest `.attach()` test per route when needed).

## Course preview authorization (added)
`course-preview.api-spec.ts` runs the **real** `JwtAuthGuard` and the **real** `GetCoursePlayerHandler` (database stubbed) over HTTP:
`GET /api/courses/:id/player` → 401 without a token; 200 for the owner in **every** status; 200 for `ADMIN` / `SUPERADMIN` on any course; **403 for another creator and for a student** (no signed file URLs are minted for a rejected caller); 404 for an unknown course. `GET /api/admin/courses` → 403 for creators, 200 for admins, status filter validated.
Unit tests: `test/unit/courses/course-access.spec.ts` (the rule), `course-player.handler.spec.ts` (unpublished lessons included, signed URLs), `learn-access.spec.ts` (students keep the enrollment rules; `FileAccessService` token expiry/tamper checks).
