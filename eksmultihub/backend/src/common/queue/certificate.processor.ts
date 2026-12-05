import { Injectable, OnModuleInit } from '@nestjs/common';
import { Job, UnrecoverableError } from 'bullmq';
import { PrismaService } from '../prisma/prisma.service';
import { EmailService } from '../email/email.service';
import { PinoLoggerService } from '../logger/pino-logger.service';
import { StorageService } from '../storage/storage.service';
import { JobQueues } from './job-queues.service';
import { CpuPool } from './cpu-pool.service';
import { CertificateJobData, QUEUES } from './job-contracts';
import { TaskFailedError } from './worker-pool';
import { certificateCode } from '../../shared/certificate-code';
import { env } from '../../config/env';

/**
 * certificate-generation: I/O orchestration on the main thread, CPU rendering in a worker thread.
 *
 *   load data (Prisma) → render PDF (CpuPool / worker thread) → store (Local/S3 only) →
 *   one DB transaction { enrollment.certificate*, outbox: certificate.issued } → email
 *
 * Idempotent: a job that runs twice (duplicate event after retention purge, manual retry) finds
 * `certificateIssuedAt` and does nothing, so no second PDF / event / email.
 */
@Injectable()
export class CertificateProcessor implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: EmailService,
    private readonly logger: PinoLoggerService,
    private readonly storage: StorageService,
    private readonly queues: JobQueues,
    private readonly pool: CpuPool,
  ) {}

  onModuleInit() {
    this.queues.registerWorker(QUEUES.CERTIFICATE, (job) => this.process(job));
  }

  async process(job: Job<CertificateJobData>): Promise<void> {
    const { enrollmentId } = job.data;
    const enrollment = await this.prisma.enrollment.findUnique({
      where: { id: enrollmentId },
      include: {
        user: true,
        course: { include: { creator: true, sections: { include: { lessons: { where: { isPublished: true }, select: { durationSeconds: true } } } } } },
      },
    });
    if (!enrollment) return void this.logger.warn(`certificate job ${job.id}: enrollment ${enrollmentId} no longer exists`, 'CertificateProcessor');
    if (enrollment.status !== 'COMPLETED') return void this.logger.warn(`certificate job ${job.id}: enrollment is ${enrollment.status}, skipping`, 'CertificateProcessor');
    if (enrollment.certificateIssuedAt) return; // already done — idempotent no-op

    const lessons = enrollment.course.sections.flatMap((s) => s.lessons);
    const code = certificateCode(enrollment.id);
    const studentName = [enrollment.user.firstName, enrollment.user.lastName].filter(Boolean).join(' ') || enrollment.user.email;

    let pdf: Buffer;
    try {
      const bytes = await this.pool.run(
        'render-certificate-pdf',
        {
          studentName,
          courseTitle: enrollment.course.title,
          instructorName: [enrollment.course.creator.firstName, enrollment.course.creator.lastName].filter(Boolean).join(' '),
          completedOn: (enrollment.completedAt ?? new Date()).toISOString().slice(0, 10),
          code,
          lessonCount: lessons.length,
          totalMinutes: Math.round(lessons.reduce((a, l) => a + l.durationSeconds, 0) / 60),
        },
        { onProgress: (p) => void job.updateProgress(Math.round(p * 80)) },
      );
      pdf = Buffer.from(bytes);
    } catch (err) {
      // a deterministic task bug will not fix itself on retry; crashes/timeouts (WorkerCrashed/Timeout) DO get retried
      if (err instanceof TaskFailedError) throw new UnrecoverableError(err.message);
      throw err;
    }

    // Cloudinary can't hold PDFs; Local and S3 can. Without a stored file the certificate page still renders on demand.
    let assetId: string | null = null;
    const adapter = await this.storage.getActiveAdapter();
    if (adapter.acceptsAnyFile) {
      const asset = await this.storage.save({
        file: { buffer: pdf, originalName: `certificate-${code}.pdf`, mimeType: 'application/pdf', size: pdf.length },
        category: 'DOCUMENT',
        purpose: 'CERTIFICATE',
        ownerId: enrollment.userId,
        entityType: 'Enrollment',
        entityId: enrollment.id,
      });
      assetId = asset.id;
    }
    await job.updateProgress(90);

    await this.prisma.$transaction([
      this.prisma.enrollment.update({
        where: { id: enrollment.id },
        data: { certificateIssuedAt: new Date(), certificateAssetId: assetId },
      }),
      this.prisma.outboxEvent.create({
        data: {
          aggregateType: 'Enrollment',
          aggregateId: enrollment.id,
          eventType: 'CertificateIssuedEvent',
          payload: { enrollmentId: enrollment.id, userId: enrollment.userId, courseId: enrollment.courseId, certificateCode: code },
          topic: 'certificate.issued',
          component: 'immediate',
          correlationId: job.data.correlationId ?? null,
          causationId: job.data.causationId ?? null,
        },
      }),
    ]);

    await this.email.send(
      enrollment.user.email,
      `Your certificate for ${enrollment.course.title} is ready!`,
      `<p>Congratulations on completing <b>${enrollment.course.title}</b>!</p><p><a href="${env.frontendUrl}/certificate/${enrollment.id}">View and download your certificate</a> (no. ${code}).</p>`,
    );
    await job.updateProgress(100);
  }
}
