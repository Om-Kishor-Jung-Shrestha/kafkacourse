import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { certificateCode } from '../../shared/certificate-code';
import { FileUrlService } from '../../common/storage/file-url.service';

/** Certificate of completion. The code is derived from the enrollment id, so it can be verified publicly without extra storage. */
@Injectable()
export class CertificateService {
  constructor(private prisma: PrismaService, private fileUrls: FileUrlService) {}

  codeFor(enrollmentId: string) {
    return certificateCode(enrollmentId);
  }

  private async build(enrollment: any, withPdf = false) {
    const [user, course] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: enrollment.userId }, select: { firstName: true, lastName: true, email: true } }),
      this.prisma.course.findUnique({
        where: { id: enrollment.courseId },
        include: {
          creator: { select: { firstName: true, lastName: true } },
          sections: { include: { lessons: { where: { isPublished: true }, select: { durationSeconds: true } } } },
        },
      }),
    ]);
    const lessons = course?.sections.flatMap((s) => s.lessons) ?? [];
    return {
      code: this.codeFor(enrollment.id),
      ...(await this.pdfLinks(enrollment, withPdf)),
      studentName: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email || 'Learner',
      courseTitle: course?.title ?? 'Course',
      instructorName: [course?.creator.firstName, course?.creator.lastName].filter(Boolean).join(' '),
      completedAt: enrollment.completedAt,
      lessonCount: lessons.length,
      totalSeconds: lessons.reduce((a, l) => a + l.durationSeconds, 0),
    };
  }

  async forEnrollment(enrollmentId: string, userId: string) {
    const enrollment = await this.prisma.enrollment.findUnique({ where: { id: enrollmentId } });
    if (!enrollment) throw new NotFoundException('Enrollment not found');
    if (enrollment.userId !== userId) throw new ForbiddenException('Not your enrollment');
    if (enrollment.status !== 'COMPLETED') throw new ForbiddenException('Finish every lesson to earn your certificate');
    return this.build(enrollment, true);
  }

  /** Signed, expiring links to the stored PDF — only ever returned to the certificate's owner. */
  private async pdfLinks(enrollment: any, withPdf: boolean) {
    const asset = withPdf && enrollment.certificateAssetId ? await this.prisma.fileAsset.findFirst({ where: { id: enrollment.certificateAssetId, status: 'ACTIVE' } }) : null;
    return { pdfReady: !!asset, pdfUrl: asset ? this.fileUrls.urlFor(asset) : null, pdfDownloadUrl: asset ? this.fileUrls.urlFor(asset, { download: true }) : null };
  }

  /** Public: anyone can check that a certificate code is genuine. */
  async verify(rawCode: string) {
    const suffix = rawCode.trim().toUpperCase().replace(/^MH-/, '').toLowerCase();
    if (!/^[a-z0-9]{6,12}$/.test(suffix)) throw new NotFoundException('Certificate not found');
    const enrollment = await this.prisma.enrollment.findFirst({ where: { id: { endsWith: suffix }, status: 'COMPLETED' } });
    if (!enrollment) throw new NotFoundException('Certificate not found');
    return this.build(enrollment);
  }
}
