import { Injectable, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import { PrismaService } from '../common/prisma/prisma.service';
import { EventBusService, DomainEvent } from '../common/events/event-bus.service';
import { EmailService } from '../common/email/email.service';
import { CONSUMERS } from '../shared/events';

// Fans out a handful of domain events into user-facing notifications.
@Injectable()
export class NotificationInboxProjector implements OnModuleInit {
  constructor(private prisma: PrismaService, private bus: EventBusService, private email: EmailService) {}

  onModuleInit() {
    this.bus.subscribe('course.published', (e) => this.notify(e, 'COURSE_UPDATE', 'Course published', `Your course is now live.`), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('enrollment.created', (e) => this.notify(e, 'ENROLLMENT', 'New enrollment', `You have a new enrollment.`, true), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('payment.completed', (e) => this.notify(e, 'PAYMENT', 'Payment received', `Your payment was processed successfully.`), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('review.created', (e) => this.notify(e, 'REVIEW', 'New review', `Your course received a new review.`, true), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('payout.requested', (e) => this.notifyPayout(e, 'Payout requested', 'Your payout request has been submitted.'), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('payout.processed', (e) => this.notifyPayout(e, 'Payout processed', `Your payout status is now ${e.payload.status}.`), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('certificate.issued', (e) => this.notify(e, 'COURSE_UPDATE', 'Your certificate is ready', 'Your certificate of completion has been issued — download it from My learning.'), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('payment.refunded', (e) => this.notify(e, 'PAYMENT', 'Refund issued', 'Your refund was processed. The course was removed from My learning.'), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('user.google.linked', (e) => this.notify(e, 'SYSTEM', 'Google account connected', 'A Google account was connected to your MultiHub account.'), { consumer: CONSUMERS.notifications });
    this.bus.subscribe('user.google.unlinked', (e) => this.notify(e, 'SYSTEM', 'Google account disconnected', 'Your Google account was disconnected. If this wasn\'t you, change your password now.'), { consumer: CONSUMERS.notifications });
    // New learners get a welcome email + notification — driven by the event, not by the sign-up request.
    this.bus.subscribe('user.registered', (e) => this.welcome(e), { consumer: CONSUMERS.welcome });
    // Admins are alerted when a creator submits a course for review.
    this.bus.subscribe('course.pending_review', (e) => this.alertAdminsOfSubmission(e), { consumer: CONSUMERS.adminAlerts });
    this.bus.subscribe('course.rejected', (e) => this.notify(e, 'COURSE_UPDATE', 'Course needs changes', 'Your course submission needs updates before it can be published.', true), { consumer: CONSUMERS.notifications });
  }

  private async welcome(event: DomainEvent) {
    const userId = event.payload.userId as string;
    await this.insert(event, userId, 'SYSTEM', 'Welcome to MultiHub', 'Your account is ready — find your first course in the catalog.');
    await this.email.sendWelcome(event.payload.email as string, (event.payload.firstName as string | undefined) ?? 'there');
  }

  private async alertAdminsOfSubmission(event: DomainEvent) {
    const course = await this.prisma.course.findUnique({ where: { id: event.payload.courseId as string }, select: { title: true } });
    const admins = await this.prisma.user.findMany({ where: { role: { in: ['ADMIN', 'SUPERADMIN'] }, status: 'ACTIVE' }, select: { id: true } });
    for (const a of admins) await this.insert(event, a.id, 'COURSE_UPDATE', 'Course awaiting review', `“${course?.title ?? 'A course'}” was submitted for review.`);
  }

  private async notifyPayout(event: DomainEvent, title: string, message: string) {
    const creatorId = event.payload.creatorId as string | undefined;
    if (!creatorId) return;
    await this.insert(event, creatorId, 'PAYMENT', title, message);
  }

  private async notify(event: DomainEvent, type: string, title: string, message: string, toCreator = false) {
    // Course events carry `creatorId`; learner events carry `userId`.
    let userId = (event.payload.userId ?? event.payload.creatorId) as string | undefined;
    if (toCreator && event.payload.courseId) {
      const course = await this.prisma.course.findUnique({ where: { id: event.payload.courseId as string } });
      userId = course?.creatorId;
    }
    if (!userId) return;
    await this.insert(event, userId, type, title, message);
  }

  /**
   * Idempotent write: the notification id is derived from (event, user, type, title), so a re-run after a crash
   * (or a duplicate delivery that slipped past the Inbox) upserts the same rows instead of creating duplicates,
   * and both tables are written atomically.
   */
  private async insert(event: DomainEvent, userId: string, type: string, title: string, message: string) {
    const id = 'n' + crypto.createHash('sha1').update(`${event.id}|${userId}|${type}|${title}`).digest('hex').slice(0, 24);
    await this.prisma.$transaction([
      this.prisma.notification.upsert({
        where: { id },
        update: {},
        create: { id, userId, type: type as any, title, message, metadata: event.payload as any },
      }),
      this.prisma.rmNotificationInbox.upsert({
        where: { id },
        update: {},
        create: { id, userId, type: type as any, title, message, createdAt: new Date() },
      }),
    ]);
  }
}
