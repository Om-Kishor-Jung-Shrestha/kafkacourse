import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ReviewSort } from './dto/review.request.dto';
import { RatingSummary, ratingSummary } from './rating-summary';

export type { RatingSummary };

export type EligibilityReason = 'ELIGIBLE' | 'ALREADY_REVIEWED' | 'COURSE_UNAVAILABLE' | 'NOT_ENROLLED' | 'ENROLLMENT_INACTIVE' | 'PURCHASE_REQUIRED';

export interface Eligibility {
  eligible: boolean;
  reason: EligibilityReason;
}

/** What a PUBLIC response may contain about a review: never the reviewer's id, e-mail or any account data. */
export const PUBLIC_REVIEW_SELECT = {
  id: true,
  rating: true,
  comment: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { firstName: true, lastName: true, avatarUrl: true } },
} as const;

const ORDER: Record<ReviewSort, any[]> = {
  newest: [{ createdAt: 'desc' }, { id: 'desc' }],
  oldest: [{ createdAt: 'asc' }, { id: 'asc' }],
  highest: [{ rating: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
  lowest: [{ rating: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
};

const isUniqueViolation = (e: unknown) => (e as { code?: string })?.code === 'P2002';

/**
 * Ratings & written reviews.
 *
 * Eligibility is decided HERE, from trusted database state only (never from a client flag):
 *   • the course exists and is PUBLISHED, and
 *   • the learner has an ACTIVE or COMPLETED enrollment (REFUNDED / DROPPED do not count), and
 *   • a paid course (priceCents > 0) additionally needs a COMPLETED payment for that learner + course.
 *     A FREE course is reviewable after a valid free enrollment.
 * One review per learner per course is enforced by the unique (userId, courseId) index — the race-safe guard — so two concurrent
 * POSTs can never both succeed. Rating averages are computed by the database on every read (aggregate / groupBy), so they cannot
 * go stale after create, edit or delete.
 */
@Injectable()
export class ReviewService {
  constructor(private prisma: PrismaService) {}

  async eligibility(userId: string, courseId: string): Promise<Eligibility> {
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, select: { id: true, status: true, priceCents: true } });
    if (!course || course.status !== 'PUBLISHED') return { eligible: false, reason: 'COURSE_UNAVAILABLE' };

    const existing = await this.prisma.review.findUnique({ where: { userId_courseId: { userId, courseId } }, select: { id: true } });
    if (existing) return { eligible: false, reason: 'ALREADY_REVIEWED' };

    const enrollment = await this.prisma.enrollment.findUnique({ where: { userId_courseId: { userId, courseId } }, select: { status: true } });
    if (!enrollment) return { eligible: false, reason: 'NOT_ENROLLED' };
    if (enrollment.status !== 'ACTIVE' && enrollment.status !== 'COMPLETED') return { eligible: false, reason: 'ENROLLMENT_INACTIVE' };

    if (course.priceCents > 0) {
      const paid = await this.prisma.payment.findFirst({ where: { userId, courseId, status: 'COMPLETED' }, select: { id: true } });
      if (!paid) return { eligible: false, reason: 'PURCHASE_REQUIRED' };
    }
    return { eligible: true, reason: 'ELIGIBLE' };
  }

  async create(userId: string, courseId: string, rating: number, comment?: string) {
    const { eligible, reason } = await this.eligibility(userId, courseId);
    if (!eligible) {
      if (reason === 'COURSE_UNAVAILABLE') throw new NotFoundException('Course not found');
      if (reason === 'ALREADY_REVIEWED') throw new ConflictException('You have already reviewed this course');
      throw new ForbiddenException('Only learners who have enrolled in (and, for paid courses, purchased) this course can review it');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const review = await tx.review.create({ data: { userId, courseId, rating, comment: comment ?? null }, select: { ...PUBLIC_REVIEW_SELECT } });
        await tx.outboxEvent.create({
          data: {
            aggregateType: 'Review',
            aggregateId: review.id,
            eventType: 'ReviewCreatedEvent',
            payload: { reviewId: review.id, courseId, rating },
            topic: 'review.created',
            component: 'durable',
          },
        });
        return review;
      });
    } catch (e) {
      // The unique (userId, courseId) index is the final arbiter when two requests race past the check above.
      if (isUniqueViolation(e)) throw new ConflictException('You have already reviewed this course');
      throw e;
    }
  }

  /** Loads a review and proves the caller owns it. 404 when it does not exist, 403 when it belongs to someone else. */
  private async owned(userId: string, reviewId: string) {
    const review = await this.prisma.review.findUnique({ where: { id: reviewId }, select: { id: true, userId: true, courseId: true, rating: true } });
    if (!review) throw new NotFoundException('Review not found');
    if (review.userId !== userId) throw new ForbiddenException('You can only change your own review');
    return review;
  }

  async update(userId: string, reviewId: string, patch: { rating?: number; comment?: string | null }) {
    if (patch.rating === undefined && patch.comment === undefined) throw new BadRequestException('Nothing to update');
    const review = await this.owned(userId, reviewId);
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.review.update({
        where: { id: review.id },
        data: { ...(patch.rating !== undefined ? { rating: patch.rating } : {}), ...(patch.comment !== undefined ? { comment: patch.comment || null } : {}) },
        select: { ...PUBLIC_REVIEW_SELECT },
      });
      await tx.outboxEvent.create({
        data: { aggregateType: 'Review', aggregateId: review.id, eventType: 'ReviewUpdatedEvent', payload: { reviewId: review.id, courseId: review.courseId, rating: updated.rating }, topic: 'review.updated', component: 'durable' },
      });
      return updated;
    });
  }

  async remove(userId: string, reviewId: string) {
    const review = await this.owned(userId, reviewId);
    await this.prisma.$transaction(async (tx) => {
      await tx.review.delete({ where: { id: review.id } });
      await tx.outboxEvent.create({
        data: { aggregateType: 'Review', aggregateId: review.id, eventType: 'ReviewDeletedEvent', payload: { reviewId: review.id, courseId: review.courseId }, topic: 'review.deleted', component: 'durable' },
      });
    });
    return { deleted: true };
  }

  /** The caller's own review of a course (or null) — includes nothing the caller could not already see. */
  mine(userId: string, courseId: string) {
    return this.prisma.review.findUnique({ where: { userId_courseId: { userId, courseId } }, select: { ...PUBLIC_REVIEW_SELECT } });
  }

  summary(courseId: string): Promise<RatingSummary> {
    return ratingSummary(this.prisma, courseId);
  }

  /** One page of public reviews + the summary. Two queries for the page (rows + total) — no per-row lookups (no N+1). */
  async list(courseId: string, opts: { page?: number; pageSize?: number; sort?: ReviewSort } = {}) {
    const page = Math.max(1, opts.page ?? 1);
    const pageSize = Math.min(50, Math.max(1, opts.pageSize ?? 10));
    const course = await this.prisma.course.findUnique({ where: { id: courseId }, select: { status: true } });
    if (!course || course.status !== 'PUBLISHED') throw new NotFoundException('Course not found');
    const [items, total, summary] = await Promise.all([
      this.prisma.review.findMany({ where: { courseId }, orderBy: ORDER[opts.sort ?? 'newest'], skip: (page - 1) * pageSize, take: pageSize, select: { ...PUBLIC_REVIEW_SELECT } }),
      this.prisma.review.count({ where: { courseId } }),
      this.summary(courseId),
    ]);
    return { items, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), summary };
  }
}
