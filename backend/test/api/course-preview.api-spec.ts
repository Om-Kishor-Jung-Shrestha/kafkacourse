import { INestApplication } from '@nestjs/common';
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
import { FileAccessService } from '../../src/common/storage/file-access.service';
import { createApiApp } from './helpers/create-api-app';

/**
 * Preview authorisation, end to end over HTTP: the REAL JwtAuthGuard + REAL GetCoursePlayerHandler (+ real signed-URL
 * minting) run; only the database is a stub. Proves the BACKEND enforces who may preview — not the frontend.
 */
describe('GET /api/courses/:id/player (preview) and GET /api/admin/courses', () => {
  let app: INestApplication;
  let tokenFor: (role?: string, id?: string) => string;
  const prisma = { course: { findUnique: jest.fn(), findMany: jest.fn() }, fileAsset: { findMany: jest.fn() } };

  const course = (status: string) => ({
    id: 'c1', creatorId: 'creator-1', status, title: 'T', slug: 't', creator: { firstName: 'A', lastName: 'B', avatarUrl: null },
    sections: [{ id: 's1', title: 'S', lessons: [{ id: 'l1', title: 'L', isPublished: false, videoAssetId: 'v1', videoUrl: null, durationSeconds: 5 }] }],
    resources: [],
  });

  beforeAll(async () => {
    const fileUrls = new FileUrlService(new FileAccessService());
    ({ app, tokenFor } = await createApiApp(CourseController, [
      [CreateCourseHandler, {}], [SubmitCourseHandler, {}], [ApproveRejectCourseHandler, {}], [GetCourseCatalogHandler, {}], [GetCourseDetailHandler, {}],
      [GetCoursePlayerHandler, new GetCoursePlayerHandler(prisma as any, fileUrls) as any],
      [PrismaService, prisma], [StorageService, {}], [FileUrlService, fileUrls as any],
    ]));
  });
  afterAll(async () => app.close());
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.fileAsset.findMany.mockResolvedValue([{ id: 'v1', isPublic: false, mimeType: 'video/mp4', originalName: 'v.mp4', sizeBytes: 9 }]);
  });

  it('401 without a token', async () => {
    await request(app.getHttpServer()).get('/api/courses/c1/player').expect(401);
  });

  it.each(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'])('200 for the owner on a %s course, with a signed video URL', async (status) => {
    prisma.course.findUnique.mockResolvedValue(course(status));
    const res = await request(app.getHttpServer()).get('/api/courses/c1/player').set('Authorization', `Bearer ${tokenFor('CREATOR', 'creator-1')}`).expect(200);
    expect(res.body.mode).toBe('preview');
    expect(res.body.course.sections[0].lessons[0].videoUrl).toMatch(/^\/api\/files\/v1\?t=/);
  });

  it.each(['ADMIN', 'SUPERADMIN'])('200 for %s on a course they did not create', async (role) => {
    prisma.course.findUnique.mockResolvedValue(course('PENDING_REVIEW'));
    await request(app.getHttpServer()).get('/api/courses/c1/player').set('Authorization', `Bearer ${tokenFor(role, 'staff-1')}`).expect(200);
  });

  it('403 for a different creator', async () => {
    prisma.course.findUnique.mockResolvedValue(course('DRAFT'));
    await request(app.getHttpServer()).get('/api/courses/c1/player').set('Authorization', `Bearer ${tokenFor('CREATOR', 'creator-2')}`).expect(403);
  });

  it('403 for a student — no bypass of enrollment / purchase, and no file URLs are minted', async () => {
    prisma.course.findUnique.mockResolvedValue(course('PUBLISHED'));
    const res = await request(app.getHttpServer()).get('/api/courses/c1/player').set('Authorization', `Bearer ${tokenFor('USER', 'student-1')}`).expect(403);
    expect(JSON.stringify(res.body)).not.toContain('/api/files/');
  });

  it('404 for an unknown course', async () => {
    prisma.course.findUnique.mockResolvedValue(null);
    await request(app.getHttpServer()).get('/api/courses/nope/player').set('Authorization', `Bearer ${tokenFor('ADMIN')}`).expect(404);
  });

  describe('GET /api/admin/courses (staff course list)', () => {
    it('403 for a creator, 200 for an admin and a super admin', async () => {
      prisma.course.findMany.mockResolvedValue([{ id: 'c1', title: 'T', slug: 't', status: 'DRAFT', thumbnailUrl: null, priceCents: 0, createdAt: new Date(), publishedAt: null, _count: { enrollments: 0 }, creator: { firstName: 'A', lastName: 'B', email: 'a@b.co' } }]);
      await request(app.getHttpServer()).get('/api/admin/courses').set('Authorization', `Bearer ${tokenFor('CREATOR')}`).expect(403);
      const res = await request(app.getHttpServer()).get('/api/admin/courses').set('Authorization', `Bearer ${tokenFor('ADMIN')}`).expect(200);
      expect(res.body[0]).toMatchObject({ id: 'c1', status: 'DRAFT', creatorName: 'A B' });
      await request(app.getHttpServer()).get('/api/admin/courses').set('Authorization', `Bearer ${tokenFor('SUPERADMIN')}`).expect(200);
    });

    it('filters by a valid status and ignores an invalid one', async () => {
      prisma.course.findMany.mockResolvedValue([]);
      await request(app.getHttpServer()).get('/api/admin/courses?status=PUBLISHED').set('Authorization', `Bearer ${tokenFor('ADMIN')}`).expect(200);
      expect(prisma.course.findMany.mock.calls[0][0].where).toEqual({ status: 'PUBLISHED' });
      await request(app.getHttpServer()).get('/api/admin/courses?status=HACK').set('Authorization', `Bearer ${tokenFor('ADMIN')}`).expect(200);
      expect(prisma.course.findMany.mock.calls[1][0].where).toBeUndefined();
    });
  });
});
