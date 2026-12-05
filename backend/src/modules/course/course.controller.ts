import { BadRequestException, Body, Controller, ForbiddenException, Delete, Get, NotFoundException, Param, Patch, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { CreateCourseDto, ListCoursesQueryDto, RejectCourseDto, UpdateCourseDto } from './dto/course.request.dto';
import { courseData } from './course-fields';
import { normalizeVideoUrl } from '../../common/validation/video-url';
import { FileUrlService } from '../../common/storage/file-url.service';
import { CreateCourseHandler } from './commands/create-course.handler';
import { SubmitCourseHandler } from './commands/submit-course.handler';
import { ApproveRejectCourseHandler } from './commands/approve-reject-course.handler';
import { GetCourseCatalogHandler } from './queries/get-course-catalog.handler';
import { GetCourseDetailHandler } from './queries/get-course-detail.handler';
import { GetCoursePlayerHandler } from './queries/get-course-player.handler';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';

@Controller('api')
export class CourseController {
  constructor(
    private createHandler: CreateCourseHandler,
    private submitHandler: SubmitCourseHandler,
    private approveRejectHandler: ApproveRejectCourseHandler,
    private catalogHandler: GetCourseCatalogHandler,
    private detailHandler: GetCourseDetailHandler,
    private playerHandler: GetCoursePlayerHandler,
    private prisma: PrismaService,
    private storage: StorageService,
    private fileUrls: FileUrlService,
  ) {}

  @Get('courses')
  list(@Query() query: ListCoursesQueryDto) {
    return this.catalogHandler.execute({ page: query.page ?? 1, limit: query.limit ?? 20, category: query.category, q: query.q });
  }

  // Public: only PUBLISHED/ARCHIVED courses are visible; drafts / pending / rejected are 404 here.
  @Get('courses/:slug')
  detail(@Param('slug') slug: string) {
    return this.detailHandler.execute(slug);
  }

  // Creator Studio "Preview": the landing page exactly as learners will see it, for the course's own creator / admins.
  @UseGuards(JwtAuthGuard)
  @Get('courses/:slug/preview')
  async preview(@Param('slug') slug: string, @CurrentUser() user: any) {
    const course = await this.prisma.course.findUnique({ where: { slug } });
    if (!course) throw new NotFoundException('Course not found');
    if (course.creatorId !== user.id && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') throw new ForbiddenException('Not your course');
    return this.detailHandler.execute(slug, { anyStatus: true });
  }

  // Course PLAYER for a preview (no enrollment): the course's creator, or an ADMIN / SUPERADMIN, in any status.
  // Students never get content from here — they use GET /api/enrollments/:id/learn (enrollment-gated).
  @UseGuards(JwtAuthGuard)
  @Get('courses/:id/player')
  player(@Param('id') id: string, @CurrentUser() user: any) {
    return this.playerHandler.execute(id, user);
  }

  // Admin console: every course in the platform (any status) so staff can find and preview any of them.
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/courses')
  async allCourses(@Query('status') status?: string) {
    const allowed = ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED', 'REJECTED', 'ARCHIVED'];
    const rows = await this.prisma.course.findMany({
      where: status && allowed.includes(status) ? { status: status as any } : undefined,
      include: { creator: { select: { firstName: true, lastName: true, email: true } }, _count: { select: { enrollments: true } } },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return rows.map((c) => ({
      id: c.id, title: c.title, slug: c.slug, status: c.status, thumbnailUrl: c.thumbnailUrl, priceCents: c.priceCents,
      createdAt: c.createdAt, publishedAt: c.publishedAt, enrollments: c._count.enrollments,
      creatorName: [c.creator.firstName, c.creator.lastName].filter(Boolean).join(' ') || c.creator.email,
    }));
  }

  // Live "ready to submit?" checklist for the Review & Publish tab (same rules the submit endpoint enforces).
  @UseGuards(JwtAuthGuard)
  @Get('courses/:id/readiness')
  async readiness(@Param('id') id: string, @CurrentUser() user: any) {
    await this.assertCanEdit(id, user);
    const { ready, issues, warnings } = await this.submitHandler.readiness(id);
    return { ready, issues, warnings };
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CREATOR', 'ADMIN')
  @Get('courses/mine/list')
  async myCourses(@CurrentUser() user: any) {
    const courses = await this.prisma.course.findMany({
      where: { creatorId: user.id },
      include: {
        _count: { select: { enrollments: true, reviews: true } },
        sections: { orderBy: { order: 'asc' }, include: { lessons: { orderBy: { order: 'asc' } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    // Attach file metadata (name/size/type) for uploaded videos — the browser never sees storage references.
    const ids = courses.flatMap((c) => [c.promoVideoAssetId, ...c.sections.flatMap((s) => s.lessons.map((l) => l.videoAssetId))]).filter(Boolean) as string[];
    const assets = ids.length ? await this.prisma.fileAsset.findMany({ where: { id: { in: ids }, status: 'ACTIVE' } }) : [];
    const meta = (id?: string | null) => { const a = assets.find((x) => x.id === id); return a ? { assetId: a.id, name: a.originalName, mimeType: a.mimeType, sizeBytes: Number(a.sizeBytes) } : null; };
    return courses.map((c) => ({
      ...c,
      promoVideoAsset: meta(c.promoVideoAssetId),
      sections: c.sections.map((s) => ({ ...s, lessons: s.lessons.map((l) => ({ ...l, videoAsset: meta(l.videoAssetId) })) })),
    }));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CREATOR', 'ADMIN')
  @Patch('courses/:id')
  async update(@Param('id') id: string, @CurrentUser() user: any, @Body() dto: UpdateCourseDto) {
    const course = await this.assertCanEdit(id, user);
    const data = courseData(dto);
    // Pasting an intro-video LINK replaces an uploaded intro video (and schedules the file for deletion).
    const replacesPromoFile = !!data.promoVideoUrl && !!course.promoVideoAssetId;
    if (replacesPromoFile) data.promoVideoAssetId = null;
    return this.updateAndEmit(id, data, 'CourseUpdatedEvent', 'course.updated', async (tx) => {
      if (replacesPromoFile) await this.storage.requestDeletion(course.promoVideoAssetId, tx);
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CREATOR', 'ADMIN')
  @Patch('courses/:id/archive')
  async archive(@Param('id') id: string, @CurrentUser() user: any) {
    await this.assertCanEdit(id, user);
    return this.updateAndEmit(id, { status: 'ARCHIVED' }, 'CourseArchivedEvent', 'course.archived');
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CREATOR', 'ADMIN')
  @Post('courses/:id/thumbnail')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 10 * 1024 * 1024 } })) // 10MB, §14.5 COURSE_THUMBNAIL limit
  async uploadThumbnail(@Param('id') id: string, @CurrentUser() user: any, @UploadedFile() file: Express.Multer.File) {
    const course = await this.assertCanEdit(id, user);
    if (!file) throw new BadRequestException('No file uploaded');
    // Public image (shown on the catalog for everyone): stable /api/files/:id URL, no token.
    const asset = await this.storage.save({ file: { buffer: file.buffer, originalName: file.originalname, mimeType: file.mimetype, size: file.size }, category: 'IMAGE', purpose: 'COURSE_THUMBNAIL', ownerId: user.id, entityType: 'Course', entityId: id, isPublic: true });
    return this.updateAndEmit(id, { thumbnailAssetId: asset.id, thumbnailUrl: this.fileUrls.urlFor(asset) }, 'CourseUpdatedEvent', 'course.updated', async (tx) => {
      await this.storage.requestDeletion(course.thumbnailAssetId, tx);
    });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('CREATOR', 'ADMIN')
  @Post('courses')
  create(@CurrentUser() user: any, @Body() dto: CreateCourseDto) {
    return this.createHandler.execute(user.id, dto);
  }

  // ── Curriculum editing — every route verifies the caller owns the course
  // (or is an admin); previously any logged-in user could edit any course.
  @UseGuards(JwtAuthGuard)
  @Post('courses/:id/sections')
  async addSection(@Param('id') id: string, @CurrentUser() user: any, @Body() body: { title: string; order?: number }) {
    await this.assertCanEdit(id, user);
    const title = (body.title ?? '').trim();
    if (!title) throw new BadRequestException('Section title is required');
    const order = body.order ?? (await this.prisma.courseSection.count({ where: { courseId: id } })) + 1;
    const last = await this.prisma.courseSection.findFirst({ where: { courseId: id }, orderBy: { order: 'desc' } });
    return this.prisma.courseSection.create({
      data: { courseId: id, title, order: Math.max(order, (last?.order ?? 0) + 1) },
      include: { lessons: true },
    });
  }

  @UseGuards(JwtAuthGuard)
  @Patch('courses/:id/sections/:sid')
  async updateSection(@Param('id') id: string, @Param('sid') sid: string, @CurrentUser() user: any, @Body() body: { title?: string }) {
    await this.assertCanEdit(id, user);
    await this.assertSectionInCourse(sid, id);
    const title = body.title?.trim();
    if (!title) throw new BadRequestException('Section title is required');
    return this.prisma.courseSection.update({ where: { id: sid }, data: { title } });
  }

  @UseGuards(JwtAuthGuard)
  @Delete('courses/:id/sections/:sid')
  async deleteSection(@Param('id') id: string, @Param('sid') sid: string, @CurrentUser() user: any) {
    await this.assertCanEdit(id, user);
    await this.assertSectionInCourse(sid, id);
    const lessons = await this.prisma.courseLesson.findMany({ where: { sectionId: sid }, select: { id: true } });
    await this.prisma.$transaction(async (tx) => {
      await this.purgeLessonFiles(lessons.map((l) => l.id), tx);
      await tx.courseSection.delete({ where: { id: sid } });
    });
    return { success: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post('courses/:id/sections/:sid/lessons')
  async addLesson(
    @Param('id') id: string,
    @Param('sid') sid: string,
    @CurrentUser() user: any,
    @Body() body: { title: string; content?: string; videoUrl?: string; durationSeconds?: number; order?: number },
  ) {
    await this.assertCanEdit(id, user);
    await this.assertSectionInCourse(sid, id);
    const title = (body.title ?? '').trim();
    if (!title) throw new BadRequestException('Lesson title is required');
    const last = await this.prisma.courseLesson.findFirst({ where: { sectionId: sid }, orderBy: { order: 'desc' } });
    return this.prisma.courseLesson.create({
      data: {
        sectionId: sid,
        title,
        content: body.content,
        videoUrl: body.videoUrl?.trim() ? normalizeVideoUrl(body.videoUrl).url : null,
        durationSeconds: Math.max(0, Number(body.durationSeconds) || 0),
        order: Math.max(body.order ?? 0, (last?.order ?? 0) + 1),
        isPublished: true,
      },
    });
  }

  @UseGuards(JwtAuthGuard)
  @Patch('courses/:id/sections/:sid/lessons/:lid')
  async updateLesson(
    @Param('id') id: string,
    @Param('sid') sid: string,
    @Param('lid') lid: string,
    @CurrentUser() user: any,
    @Body() body: { title?: string; content?: string; videoUrl?: string; durationSeconds?: number; isPublished?: boolean },
  ) {
    await this.assertCanEdit(id, user);
    await this.assertSectionInCourse(sid, id);
    const lesson = await this.prisma.courseLesson.findFirst({ where: { id: lid, sectionId: sid } });
    if (!lesson) throw new NotFoundException('Lesson not found');
    // Pasting a link (or clearing the video) replaces an uploaded video: the stored file is scheduled for deletion.
    const newUrl = body.videoUrl === undefined ? undefined : body.videoUrl.trim() ? normalizeVideoUrl(body.videoUrl).url : null;
    const replacesUpload = newUrl !== undefined && !!lesson.videoAssetId;
    return this.prisma.$transaction(async (tx) => {
      if (replacesUpload) await this.storage.requestDeletion(lesson.videoAssetId, tx);
      return tx.courseLesson.update({
        where: { id: lid },
        data: {
          ...(replacesUpload ? { videoAssetId: null } : {}),
          title: body.title?.trim() || undefined,
          content: body.content,
          videoUrl: newUrl,
          durationSeconds: body.durationSeconds === undefined ? undefined : Math.max(0, Number(body.durationSeconds) || 0),
          isPublished: body.isPublished,
        },
      });
    });
  }

  @UseGuards(JwtAuthGuard)
  @Delete('courses/:id/sections/:sid/lessons/:lid')
  async deleteLesson(@Param('id') id: string, @Param('sid') sid: string, @Param('lid') lid: string, @CurrentUser() user: any) {
    await this.assertCanEdit(id, user);
    await this.assertSectionInCourse(sid, id);
    const lesson = await this.prisma.courseLesson.findFirst({ where: { id: lid, sectionId: sid } });
    if (!lesson) throw new NotFoundException('Lesson not found');
    await this.prisma.$transaction(async (tx) => {
      await this.purgeLessonFiles([lid], tx);
      await tx.userLessonProgress.deleteMany({ where: { lessonId: lid } });
      await tx.courseLesson.delete({ where: { id: lid } });
    });
    return { success: true };
  }

  @UseGuards(JwtAuthGuard)
  @Post('courses/:id/submit')
  submit(@Param('id') id: string, @CurrentUser() user: any) {
    return this.submitHandler.execute(id, user.id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch('admin/courses/:id/approve')
  approve(@Param('id') id: string) {
    return this.approveRejectHandler.approve(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch('admin/courses/:id/reject')
  reject(@Param('id') id: string, @Body() dto: RejectCourseDto) {
    return this.approveRejectHandler.reject(id, dto.reason);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Get('admin/courses/pending')
  pending() {
    return this.prisma.course.findMany({ where: { status: 'PENDING_REVIEW' }, include: {
        creator: { select: { email: true, firstName: true, lastName: true } },
        sections: { orderBy: { order: 'asc' }, include: { lessons: { select: { id: true, title: true, durationSeconds: true, videoUrl: true } } } },
      },
      orderBy: { updatedAt: 'asc' },
    });
  }

  /** Write model + outbox event (+ optional extra steps) in ONE transaction (RULE-02) so the read model refreshes. */
  private updateAndEmit(id: string, data: Record<string, any>, eventType: string, topic: string, extra?: (tx: any) => Promise<void>) {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.course.update({ where: { id }, data });
      if (extra) await extra(tx);
      await tx.outboxEvent.create({
        data: { aggregateType: 'Course', aggregateId: id, eventType, payload: { courseId: id }, topic, component: 'durable' },
      });
      return updated;
    });
  }

  /** Schedule deletion of lesson videos + lesson resources (event-driven; rows go with the lesson/section delete). */
  private async purgeLessonFiles(lessonIds: string[], tx: any) {
    if (!lessonIds.length) return;
    const lessons = await tx.courseLesson.findMany({ where: { id: { in: lessonIds } } });
    for (const l of lessons) await this.storage.requestDeletion(l.videoAssetId, tx);
    const resources = await tx.resource.findMany({ where: { lessonId: { in: lessonIds } } });
    for (const r of resources) await this.storage.requestDeletion(r.assetId, tx);
    await tx.resource.deleteMany({ where: { lessonId: { in: lessonIds } } });
  }

  private async assertCanEdit(courseId: string, user: any) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('Course not found');
    const isStaff = user.role === 'ADMIN' || user.role === 'SUPERADMIN';
    if (course.creatorId !== user.id && !isStaff) throw new ForbiddenException('Not your course');
    return course;
  }

  private async assertSectionInCourse(sectionId: string, courseId: string) {
    const section = await this.prisma.courseSection.findFirst({ where: { id: sectionId, courseId } });
    if (!section) throw new NotFoundException('Section not found');
    return section;
  }
}
