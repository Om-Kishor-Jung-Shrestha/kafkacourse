import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { FileUrlService } from '../../../common/storage/file-url.service';
import { ratingSummary } from '../../review/rating-summary';

@Injectable()
export class GetCourseDetailHandler {
  constructor(private prisma: PrismaService, private fileUrls: FileUrlService) {}

  /**
   * Public landing-page data. Unpublished courses are invisible (404) unless `anyStatus` is set — which only the
   * authenticated preview endpoint does, for the course's own creator / admins.
   */
  async execute(slug: string, opts: { anyStatus?: boolean } = {}) {
    const course = await this.prisma.course.findUnique({
      where: { slug },
      include: {
        creator: { select: { firstName: true, lastName: true, avatarUrl: true } },
        sections: { orderBy: { order: 'asc' }, include: { lessons: { orderBy: { order: 'asc' } } } },
        _count: { select: { enrollments: true } },
      },
    });
    if (!course) throw new NotFoundException('Course not found');
    if (!opts.anyStatus && course.status !== 'PUBLISHED' && course.status !== 'ARCHIVED') throw new NotFoundException('Course not found');

    // Intro video: either a pasted link or a (public) uploaded file.
    let promoVideo: { kind: 'link' | 'file'; url: string; mimeType?: string } | null = null;
    if (course.promoVideoAssetId) {
      const a = await this.prisma.fileAsset.findFirst({ where: { id: course.promoVideoAssetId, status: 'ACTIVE' } });
      if (a) promoVideo = { kind: 'file', url: this.fileUrls.urlFor(a), mimeType: a.mimeType };
    } else if (course.promoVideoUrl) {
      promoVideo = { kind: 'link', url: course.promoVideoUrl };
    }

    // Public endpoint: expose the curriculum OUTLINE only. Video sources and lesson text are served to enrolled
    // learners via GET /api/enrollments/:id/learn (signed, expiring URLs).
    const { promoVideoAssetId: _promoVideoAssetId, promoVideoUrl: _promoVideoUrl, ...rest } = course;
    return {
      ...rest,
      promoVideo,
      // Reviews themselves are paged via GET /api/courses/:id/reviews (public fields only); the landing page needs just the summary.
      ratingSummary: await ratingSummary(this.prisma, course.id),
      sections: course.sections.map((section) => ({
        ...section,
        lessons: section.lessons
          .filter((l) => l.isPublished)
          .map(({ videoUrl, videoAssetId, content: _content, ...lesson }) => ({ ...lesson, hasVideo: !!(videoUrl || videoAssetId) })),
      })),
    };
  }
}
