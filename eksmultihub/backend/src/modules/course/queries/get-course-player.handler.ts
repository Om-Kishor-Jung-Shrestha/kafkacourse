import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { FileUrlService } from '../../../common/storage/file-url.service';
import { playerAssetIds, presentPlayerCourse } from '../../../common/mappers/course-player.mapper';
import { canPreviewCourse, type PreviewUser } from '../course-access';

/**
 * Course-player data for a PREVIEW: the creator of the course, or an admin / super admin, can open any course in the
 * same player students use — in any status and including unpublished lessons — without an enrollment.
 * Same response shape as GET /api/enrollments/:id/learn so the frontend reuses one player; there is no progress.
 */
@Injectable()
export class GetCoursePlayerHandler {
  constructor(private prisma: PrismaService, private fileUrls: FileUrlService) {}

  async execute(courseId: string, user: PreviewUser) {
    const course = await this.prisma.course.findUnique({
      where: { id: courseId },
      include: {
        creator: { select: { firstName: true, lastName: true, avatarUrl: true } },
        sections: { orderBy: { order: 'asc' }, include: { lessons: { orderBy: { order: 'asc' } } } }, // unpublished lessons too
        resources: true,
      },
    });
    if (!course) throw new NotFoundException('Course not found');
    if (!canPreviewCourse(user, course)) throw new ForbiddenException('You can only preview your own courses');

    const ids = playerAssetIds(course);
    const assets = ids.length ? await this.prisma.fileAsset.findMany({ where: { id: { in: ids }, status: 'ACTIVE' } }) : [];
    return { mode: 'preview' as const, enrollment: null, course: presentPlayerCourse(course, assets, this.fileUrls), completedLessonIds: [] as string[] };
  }
}
