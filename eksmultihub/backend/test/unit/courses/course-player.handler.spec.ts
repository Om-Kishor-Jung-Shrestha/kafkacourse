import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { GetCoursePlayerHandler } from '../../../src/modules/course/queries/get-course-player.handler';
import { FileUrlService } from '../../../src/common/storage/file-url.service';
import { FileAccessService } from '../../../src/common/storage/file-access.service';

const asset = (id: string, isPublic = false) => ({ id, isPublic, mimeType: 'video/mp4', originalName: `${id}.mp4`, sizeBytes: 1024, status: 'ACTIVE' });

function setup(status = 'DRAFT') {
  const course = {
    id: 'c1', creatorId: 'creator-1', status, title: 'Draft course', slug: 'draft-course',
    creator: { firstName: 'C', lastName: 'R', avatarUrl: null },
    sections: [{ id: 's1', title: 'Intro', lessons: [
      { id: 'l1', title: 'Published lesson', isPublished: true, videoAssetId: 'v1', videoUrl: null, durationSeconds: 60 },
      { id: 'l2', title: 'Unpublished lesson', isPublished: false, videoAssetId: null, videoUrl: 'https://youtu.be/abc', durationSeconds: 30 },
    ] }],
    resources: [{ id: 'r1', lessonId: 'l1', name: 'Slides', description: null, assetId: 'f1' }],
  };
  const prisma = { course: { findUnique: jest.fn().mockResolvedValue(course) }, fileAsset: { findMany: jest.fn().mockResolvedValue([asset('v1'), { ...asset('f1'), mimeType: 'application/pdf', originalName: 'slides.pdf' }]) } };
  const handler = new GetCoursePlayerHandler(prisma as any, new FileUrlService(new FileAccessService()));
  return { handler, prisma, course };
}

describe('GetCoursePlayerHandler (preview without enrollment)', () => {
  it.each(['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'])('the owner can preview their own %s course', async (status) => {
    const { handler } = setup(status);
    const res = await handler.execute('c1', { id: 'creator-1', role: 'CREATOR' });
    expect(res.mode).toBe('preview');
    expect(res.enrollment).toBeNull();
    expect(res.completedLessonIds).toEqual([]);
  });

  it.each(['ADMIN', 'SUPERADMIN'])('%s can preview any course, even an unapproved draft', async (role) => {
    const { handler } = setup('PENDING_REVIEW');
    await expect(handler.execute('c1', { id: 'admin-1', role })).resolves.toMatchObject({ mode: 'preview' });
  });

  it('another creator is forbidden from a private course they do not own', async () => {
    const { handler } = setup();
    await expect(handler.execute('c1', { id: 'creator-2', role: 'CREATOR' })).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('a student is forbidden — preview is not a back door around enrollment / purchase', async () => {
    const { handler, prisma } = setup('PUBLISHED');
    await expect(handler.execute('c1', { id: 'student-1', role: 'USER' })).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.fileAsset.findMany).not.toHaveBeenCalled(); // no signed URLs are minted for a rejected caller
  });

  it('404 for an unknown course', async () => {
    const { handler, prisma } = setup();
    prisma.course.findUnique.mockResolvedValue(null);
    await expect(handler.execute('nope', { id: 'admin-1', role: 'ADMIN' })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('includes unpublished lessons and signs private video / resource URLs', async () => {
    const { handler } = setup();
    const res = await handler.execute('c1', { id: 'creator-1', role: 'CREATOR' });
    const lessons = res.course.sections[0].lessons;
    expect(lessons.map((l: any) => l.id)).toEqual(['l1', 'l2']);
    expect(lessons[0].videoUrl).toMatch(/^\/api\/files\/v1\?t=\d+\./); // private asset ⇒ signed token
    expect(lessons[0].hasUploadedVideo).toBe(true);
    expect(lessons[1].videoUrl).toBe('https://youtu.be/abc'); // pasted link is passed through
    expect(res.course.resources[0]).toMatchObject({ title: 'Slides', fileName: 'slides.pdf' });
    expect(res.course.resources[0].downloadUrl).toContain('download=1');
  });

  it('asks the database for the unpublished lessons too (no isPublished filter)', async () => {
    const { handler, prisma } = setup();
    await handler.execute('c1', { id: 'creator-1', role: 'CREATOR' });
    const include = prisma.course.findUnique.mock.calls[0][0].include;
    expect(JSON.stringify(include.sections.include.lessons)).not.toContain('isPublished');
  });
});
