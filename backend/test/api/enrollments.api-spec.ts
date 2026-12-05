import { ConflictException, INestApplication } from '@nestjs/common';
import request from 'supertest';
import { EnrollmentController } from '../../src/modules/enrollment/enrollment.controller';
import { CertificateService } from '../../src/modules/enrollment/certificate.service';
import { CreateEnrollmentHandler } from '../../src/modules/enrollment/commands/create-enrollment.handler';
import { UpdateProgressHandler } from '../../src/modules/enrollment/commands/update-progress.handler';
import { LessonProgressHandler } from '../../src/modules/enrollment/commands/lesson-progress.handler';
import { createApiApp } from './helpers/create-api-app';

describe('Enrollments API (/api/enrollments) — every route requires authentication', () => {
  let app: INestApplication;
  let tokenFor: (role?: string, id?: string) => string;
  const createHandler = { execute: jest.fn() };
  const progressHandler = { execute: jest.fn() };
  const lessonProgress = { myEnrollments: jest.fn(), learn: jest.fn(), setCompleted: jest.fn() };
  const certificates = { forEnrollment: jest.fn() };

  beforeAll(async () => {
    ({ app, tokenFor } = await createApiApp(EnrollmentController, [
      [CreateEnrollmentHandler, createHandler],
      [UpdateProgressHandler, progressHandler],
      [LessonProgressHandler, lessonProgress],
      [CertificateService, certificates],
    ]));
  });
  afterAll(async () => app.close());
  beforeEach(() => jest.clearAllMocks());

  it.each([
    ['post', '/api/enrollments/c1/enroll'],
    ['get', '/api/enrollments/me'],
    ['get', '/api/enrollments/e1/learn'],
    ['get', '/api/enrollments/e1/certificate'],
    ['post', '/api/enrollments/e1/lessons/l1/complete'],
    ['patch', '/api/enrollments/e1/progress'],
  ] as const)('401 on %s %s without a token', async (method, url) => {
    await request(app.getHttpServer())[method](url).expect(401);
  });

  it('POST /:courseId/enroll enrolls the authenticated user', async () => {
    createHandler.execute.mockResolvedValue({ id: 'e1', courseId: 'c1', userId: 'user-7' });
    const res = await request(app.getHttpServer()).post('/api/enrollments/c1/enroll').set('Authorization', `Bearer ${tokenFor('STUDENT', 'user-7')}`).expect(201);
    expect(res.body.id).toBe('e1');
    expect(createHandler.execute).toHaveBeenCalledWith('user-7', 'c1');
  });

  it('maps a duplicate enrollment (409) from the handler to the response', async () => {
    createHandler.execute.mockRejectedValue(new ConflictException('Already enrolled'));
    const res = await request(app.getHttpServer()).post('/api/enrollments/c1/enroll').set('Authorization', `Bearer ${tokenFor()}`).expect(409);
    expect(res.body.message).toBe('Already enrolled');
  });

  it('GET /me lists only the caller’s enrollments', async () => {
    lessonProgress.myEnrollments.mockResolvedValue([{ id: 'e1' }]);
    const res = await request(app.getHttpServer()).get('/api/enrollments/me').set('Authorization', `Bearer ${tokenFor('STUDENT', 'user-3')}`).expect(200);
    expect(res.body).toEqual([{ id: 'e1' }]);
    expect(lessonProgress.myEnrollments).toHaveBeenCalledWith('user-3');
  });

  it('POST /:id/lessons/:lessonId/complete defaults `completed` to true', async () => {
    lessonProgress.setCompleted.mockResolvedValue({ ok: true });
    await request(app.getHttpServer()).post('/api/enrollments/e1/lessons/l1/complete').set('Authorization', `Bearer ${tokenFor('STUDENT', 'user-3')}`).send({}).expect(201);
    expect(lessonProgress.setCompleted).toHaveBeenCalledWith('e1', 'l1', 'user-3', true);
  });

  it('POST /:id/lessons/:lessonId/complete rejects a non-boolean `completed` (400)', async () => {
    await request(app.getHttpServer()).post('/api/enrollments/e1/lessons/l1/complete').set('Authorization', `Bearer ${tokenFor()}`).send({ completed: 'yes' }).expect(400);
    expect(lessonProgress.setCompleted).not.toHaveBeenCalled();
  });
});
