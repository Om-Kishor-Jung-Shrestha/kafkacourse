import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { evaluateReadiness } from '../course-readiness';

@Injectable()
export class SubmitCourseHandler {
  constructor(private prisma: PrismaService) {}

  async readiness(courseId: string) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, include: { sections: { orderBy: { order: 'asc' }, include: { lessons: { orderBy: { order: 'asc' } } } } } });
    if (!course) throw new NotFoundException('Course not found');
    const resourceCount = await this.prisma.resource.count({ where: { courseId } });
    return { course, ...evaluateReadiness({ ...course, resourceCount }) };
  }

  /** Submit for admin review. Validation is re-run HERE on the server — the Creator Studio checklist is only a convenience. */
  async execute(courseId: string, creatorId: string) {
    const { course, ready, issues } = await this.readiness(courseId);
    if (course.creatorId !== creatorId) throw new ForbiddenException('Not your course');
    if (course.status !== 'DRAFT' && course.status !== 'REJECTED') throw new ConflictException('Only draft or rejected courses can be submitted for review');
    if (!ready) throw new BadRequestException({ message: `The course is not ready to submit: ${issues[0].message}`, issues });

    return this.prisma.$transaction(async (tx) => {
      const c = await tx.course.update({ where: { id: courseId }, data: { status: 'PENDING_REVIEW', rejectionReason: null } });
      await tx.outboxEvent.create({
        data: { aggregateType: 'Course', aggregateId: courseId, eventType: 'CoursePendingReviewEvent', payload: { courseId }, topic: 'course.pending_review', component: 'durable' },
      });
      return c;
    });
  }
}
