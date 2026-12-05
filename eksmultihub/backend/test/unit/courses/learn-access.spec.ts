import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { LessonProgressHandler } from '../../../src/modules/enrollment/commands/lesson-progress.handler';
import { FileUrlService } from '../../../src/common/storage/file-url.service';
import { FileAccessService } from '../../../src/common/storage/file-access.service';

const enrollment = (over: Record<string, unknown> = {}) => ({
  id: 'e1', userId: 'student-1', status: 'ACTIVE', courseId: 'c1',
  course: { id: 'c1', sections: [{ id: 's1', lessons: [{ id: 'l1', videoAssetId: null, videoUrl: 'https://x/y.mp4' }] }], resources: [] },
  ...over,
});

function setup(row: unknown) {
  const prisma = { enrollment: { findUnique: jest.fn().mockResolvedValue(row) }, userLessonProgress: { findMany: jest.fn().mockResolvedValue([]) }, fileAsset: { findMany: jest.fn().mockResolvedValue([]) } };
  return new LessonProgressHandler(prisma as any, new FileUrlService(new FileAccessService()));
}

describe('LessonProgressHandler.learn — students must keep following enrollment rules', () => {
  it('lets the enrolled learner in', async () => {
    const res = await setup(enrollment()).learn('e1', 'student-1');
    expect(res.mode).toBe('learn');
    expect(res.course.sections[0].lessons[0].id).toBe('l1');
  });

  it('refuses someone else’s enrollment (403) — even if they are a creator', async () => {
    await expect(setup(enrollment()).learn('e1', 'creator-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('refuses a refunded enrollment (403)', async () => {
    await expect(setup(enrollment({ status: 'REFUNDED' })).learn('e1', 'student-1')).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('404 for an unknown enrollment', async () => {
    await expect(setup(null).learn('nope', 'student-1')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('FileAccessService — private files need a valid signed token', () => {
  const access = new FileAccessService();
  it('accepts a fresh token for the same asset only', () => {
    const t = access.sign('a1', 60);
    expect(access.verify('a1', t)).toBe(true);
    expect(access.verify('a2', t)).toBe(false);
  });
  it('rejects expired, missing and tampered tokens', () => {
    const t = access.sign('a1', 60, 0);
    expect(access.verify('a1', t)).toBe(false);
    expect(access.verify('a1', undefined)).toBe(false);
    expect(access.verify('a1', t.replace(/.$/, 'x'))).toBe(false);
  });
});
