import { INestApplication, NotFoundException } from '@nestjs/common';
import request from 'supertest';
import { CourseController } from '../../src/modules/course/course.controller';
import { CreateCourseHandler } from '../../src/modules/course/commands/create-course.handler';
import { SubmitCourseHandler } from '../../src/modules/course/commands/submit-course.handler';
import { ApproveRejectCourseHandler } from '../../src/modules/course/commands/approve-reject-course.handler';
import { GetCourseCatalogHandler } from '../../src/modules/course/queries/get-course-catalog.handler';
import { GetCourseDetailHandler } from '../../src/modules/course/queries/get-course-detail.handler';
import { GetCoursePlayerHandler } from '../../src/modules/course/queries/get-course-player.handler';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { StorageService } from '../../src/common/storage/storage.service';
import { FileUrlService } from '../../src/common/storage/file-url.service';
import { createApiApp } from './helpers/create-api-app';

describe('Courses API (/api/courses, /api/admin/courses)', () => {
  let app: INestApplication;
  let tokenFor: (role?: string, id?: string) => string;
  const createHandler = { execute: jest.fn() };
  const catalogHandler = { execute: jest.fn() };
  const detailHandler = { execute: jest.fn() };
  const approveReject = { approve: jest.fn(), reject: jest.fn(), pending: jest.fn() };

  beforeAll(async () => {
    ({ app, tokenFor } = await createApiApp(CourseController, [
      [CreateCourseHandler, createHandler],
      [SubmitCourseHandler, { execute: jest.fn(), readiness: jest.fn() }],
      [ApproveRejectCourseHandler, approveReject],
      [GetCourseCatalogHandler, catalogHandler],
      [GetCourseDetailHandler, detailHandler],
      [GetCoursePlayerHandler, { execute: jest.fn() }],
      [PrismaService, {}],
      [StorageService, {}],
      [FileUrlService, {}],
    ]));
  });
  afterAll(async () => app.close());
  beforeEach(() => jest.clearAllMocks());

  describe('GET /api/courses (public catalog: pagination + filtering)', () => {
    it('applies the default page and limit', async () => {
      catalogHandler.execute.mockResolvedValue({ items: [], total: 0 });
      await request(app.getHttpServer()).get('/api/courses').expect(200);
      expect(catalogHandler.execute).toHaveBeenCalledWith({ page: 1, limit: 20, category: undefined, q: undefined });
    });

    it('coerces query-string numbers and forwards category + search text', async () => {
      catalogHandler.execute.mockResolvedValue({ items: [{ id: 'c1' }], total: 1 });
      const res = await request(app.getHttpServer()).get('/api/courses?page=2&limit=5&category=programming&q=react').expect(200);
      expect(catalogHandler.execute).toHaveBeenCalledWith({ page: 2, limit: 5, category: 'programming', q: 'react' });
      expect(res.body.items).toHaveLength(1);
    });

    it.each([['page=0'], ['page=abc'], ['limit=0']])('rejects an invalid pagination value (%s) with 400', async (qs) => {
      await request(app.getHttpServer()).get(`/api/courses?${qs}`).expect(400);
      expect(catalogHandler.execute).not.toHaveBeenCalled();
    });
  });

  describe('GET /api/courses/:slug', () => {
    it('returns the course detail', async () => {
      detailHandler.execute.mockResolvedValue({ id: 'c1', slug: 'react-101', title: 'React 101' });
      const res = await request(app.getHttpServer()).get('/api/courses/react-101').expect(200);
      expect(res.body.slug).toBe('react-101');
      expect(detailHandler.execute).toHaveBeenCalledWith('react-101');
    });

    it('maps a missing/unpublished course to 404 with a JSON message', async () => {
      detailHandler.execute.mockRejectedValue(new NotFoundException('Course not found'));
      const res = await request(app.getHttpServer()).get('/api/courses/nope').expect(404);
      expect(res.body.message).toBe('Course not found');
    });
  });

  describe('POST /api/courses (create a draft) — authentication, authorization, validation', () => {
    const body = { title: 'Modern React from Scratch' };

    it('401 without a token', async () => {
      await request(app.getHttpServer()).post('/api/courses').send(body).expect(401);
      expect(createHandler.execute).not.toHaveBeenCalled();
    });

    it('403 for a plain student', async () => {
      const res = await request(app.getHttpServer()).post('/api/courses').set('Authorization', `Bearer ${tokenFor('STUDENT')}`).send(body).expect(403);
      expect(res.body.message).toMatch(/Requires one of roles/);
      expect(createHandler.execute).not.toHaveBeenCalled();
    });

    it('400 when the title is shorter than 3 characters', async () => {
      await request(app.getHttpServer()).post('/api/courses').set('Authorization', `Bearer ${tokenFor('CREATOR')}`).send({ title: 'ab' }).expect(400);
      expect(createHandler.execute).not.toHaveBeenCalled();
    });

    it('400 for a negative price and for an unknown level', async () => {
      const auth = { Authorization: `Bearer ${tokenFor('CREATOR')}` };
      await request(app.getHttpServer()).post('/api/courses').set(auth).send({ ...body, priceCents: -1 }).expect(400);
      await request(app.getHttpServer()).post('/api/courses').set(auth).send({ ...body, level: 'WIZARD' }).expect(400);
    });

    it('201 for a creator, passing the caller and the validated DTO to the handler', async () => {
      createHandler.execute.mockResolvedValue({ id: 'c1', title: body.title, status: 'DRAFT' });
      const res = await request(app.getHttpServer())
        .post('/api/courses')
        .set('Authorization', `Bearer ${tokenFor('CREATOR', 'creator-9')}`)
        .send({ ...body, priceCents: 1999, tags: ['react'] })
        .expect(201);
      expect(res.body).toMatchObject({ id: 'c1', status: 'DRAFT' });
      expect(createHandler.execute).toHaveBeenCalledTimes(1);
      expect(createHandler.execute.mock.calls[0][0]).toBe('creator-9');
    });
  });

  describe('admin moderation endpoints', () => {
    it('403 when a creator tries to approve a course', async () => {
      await request(app.getHttpServer()).patch('/api/admin/courses/c1/approve').set('Authorization', `Bearer ${tokenFor('CREATOR')}`).expect(403);
      expect(approveReject.approve).not.toHaveBeenCalled();
    });

    it('400 when rejecting without a reason', async () => {
      await request(app.getHttpServer()).patch('/api/admin/courses/c1/reject').set('Authorization', `Bearer ${tokenFor('ADMIN')}`).send({}).expect(400);
    });
  });
});
