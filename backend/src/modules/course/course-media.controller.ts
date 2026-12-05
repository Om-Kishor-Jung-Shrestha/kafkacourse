import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, NotFoundException, Param, Patch, Post, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as crypto from 'crypto';
import * as fs from 'fs';
import * as fsp from 'fs/promises';
import * as os from 'os';
import * as path from 'path';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { FileUrlService } from '../../common/storage/file-url.service';
import { MAX_RESOURCE_BYTES, MAX_VIDEO_BYTES, isBlockedExtension, isVideoMime, resolveMime } from '../../common/storage/file-rules';

// Uploads are streamed to a temp file first (never buffered in memory — videos can be GBs), validated and handed to the
// active storage provider by StorageService.save(), and the temp file is always removed.
const TMP_DIR = path.join(os.tmpdir(), 'multihub-uploads');
fs.mkdirSync(TMP_DIR, { recursive: true, mode: 0o700 });

const diskTmp = diskStorage({
  destination: TMP_DIR,
  filename: (_req, file, cb) => cb(null, `${crypto.randomUUID()}${path.extname(file.originalname).toLowerCase().replace(/[^.a-z0-9]/g, '')}`),
});

const videoFilter = (_req: any, file: Express.Multer.File, cb: (e: Error | null, accept: boolean) => void) =>
  isVideoMime(resolveMime(file.originalname, file.mimetype)) ? cb(null, true) : cb(new BadRequestException('Only video files (MP4, WebM, MOV, MKV…) can be uploaded as a video'), false);

const resourceFilter = (_req: any, file: Express.Multer.File, cb: (e: Error | null, accept: boolean) => void) =>
  isBlockedExtension(file.originalname) ? cb(new BadRequestException('Executable files cannot be uploaded as resources'), false) : cb(null, true);

async function cleanup(file?: Express.Multer.File) {
  if (file?.path) await fsp.unlink(file.path).catch(() => {});
}

@UseGuards(JwtAuthGuard)
@Controller('api/courses/:courseId')
export class CourseMediaController {
  constructor(private prisma: PrismaService, private storage: StorageService, private fileUrls: FileUrlService) {}

  private async assertCanEdit(courseId: string, user: any) {
    const course = await this.prisma.course.findUnique({ where: { id: courseId } });
    if (!course) throw new NotFoundException('Course not found');
    if (course.creatorId !== user.id && user.role !== 'ADMIN' && user.role !== 'SUPERADMIN') throw new ForbiddenException('Not your course');
    return course;
  }

  private async findLesson(courseId: string, sectionId: string, lessonId: string) {
    const lesson = await this.prisma.courseLesson.findFirst({ where: { id: lessonId, sectionId, section: { courseId } } });
    if (!lesson) throw new NotFoundException('Lesson not found');
    return lesson;
  }

  private src(file: Express.Multer.File) {
    return { path: file.path, originalName: file.originalname, mimeType: file.mimetype, size: file.size };
  }

  // ── Lesson video upload (private: only enrolled learners / the creator get a signed URL) ──
  @Post('sections/:sectionId/lessons/:lessonId/video')
  @UseInterceptors(FileInterceptor('file', { storage: diskTmp, limits: { fileSize: MAX_VIDEO_BYTES, files: 1 }, fileFilter: videoFilter }))
  async uploadVideo(@Param('courseId') courseId: string, @Param('sectionId') sectionId: string, @Param('lessonId') lessonId: string, @CurrentUser() user: any, @UploadedFile() file: Express.Multer.File) {
    try {
      await this.assertCanEdit(courseId, user);
      const lesson = await this.findLesson(courseId, sectionId, lessonId);
      if (!file) throw new BadRequestException('No video file received');
      const asset = await this.storage.save({ file: this.src(file), category: 'VIDEO', purpose: 'LESSON_VIDEO', ownerId: user.id, entityType: 'Lesson', entityId: lessonId });

      // swap the reference and schedule the old file's deletion in ONE transaction
      await this.prisma.$transaction(async (tx) => {
        await this.storage.requestDeletion(lesson.videoAssetId, tx);
        await tx.courseLesson.update({ where: { id: lessonId }, data: { videoAssetId: asset.id, videoUrl: null } });
      });
      return { id: lessonId, videoAssetId: asset.id, videoAsset: this.fileUrls.describe(asset) };
    } finally {
      await cleanup(file);
    }
  }

  @Delete('sections/:sectionId/lessons/:lessonId/video')
  async removeVideo(@Param('courseId') courseId: string, @Param('sectionId') sectionId: string, @Param('lessonId') lessonId: string, @CurrentUser() user: any) {
    await this.assertCanEdit(courseId, user);
    const lesson = await this.findLesson(courseId, sectionId, lessonId);
    await this.prisma.$transaction(async (tx) => {
      await this.storage.requestDeletion(lesson.videoAssetId, tx);
      await tx.courseLesson.update({ where: { id: lessonId }, data: { videoAssetId: null, videoUrl: null } });
    });
    return { success: true };
  }

  // ── Course intro (promo) video: public so it can play on the landing page for everyone ──
  @Post('promo-video')
  @UseInterceptors(FileInterceptor('file', { storage: diskTmp, limits: { fileSize: MAX_VIDEO_BYTES, files: 1 }, fileFilter: videoFilter }))
  async uploadPromo(@Param('courseId') courseId: string, @CurrentUser() user: any, @UploadedFile() file: Express.Multer.File) {
    try {
      const course = await this.assertCanEdit(courseId, user);
      if (!file) throw new BadRequestException('No video file received');
      const asset = await this.storage.save({ file: this.src(file), category: 'VIDEO', purpose: 'PROMO_VIDEO', ownerId: user.id, entityType: 'Course', entityId: courseId, isPublic: true });
      await this.prisma.$transaction(async (tx) => {
        await this.storage.requestDeletion(course.promoVideoAssetId, tx);
        await tx.course.update({ where: { id: courseId }, data: { promoVideoAssetId: asset.id, promoVideoUrl: null } });
        await tx.outboxEvent.create({ data: { aggregateType: 'Course', aggregateId: courseId, eventType: 'CourseUpdatedEvent', payload: { courseId }, topic: 'course.updated', component: 'durable' } });
      });
      return { promoVideoAssetId: asset.id, promoVideo: this.fileUrls.describe(asset) };
    } finally {
      await cleanup(file);
    }
  }

  @Delete('promo-video')
  async removePromo(@Param('courseId') courseId: string, @CurrentUser() user: any) {
    const course = await this.assertCanEdit(courseId, user);
    await this.prisma.$transaction(async (tx) => {
      await this.storage.requestDeletion(course.promoVideoAssetId, tx);
      await tx.course.update({ where: { id: courseId }, data: { promoVideoAssetId: null, promoVideoUrl: null } });
    });
    return { success: true };
  }

  // ── Learning resources (PDF, PowerPoint, Word, Excel, ZIP, images…) ──
  // Attached to the whole course, or to one lesson when `lessonId` is sent. Each has a title + optional description.
  @Post('resources')
  @UseInterceptors(FileInterceptor('file', { storage: diskTmp, limits: { fileSize: MAX_RESOURCE_BYTES, files: 1 }, fileFilter: resourceFilter }))
  async uploadResource(@Param('courseId') courseId: string, @CurrentUser() user: any, @UploadedFile() file: Express.Multer.File, @Body() body: { lessonId?: string; title?: string; description?: string }) {
    try {
      await this.assertCanEdit(courseId, user);
      if (!file) throw new BadRequestException('No file received');
      let lessonId: string | null = null;
      if (body?.lessonId) {
        const lesson = await this.prisma.courseLesson.findFirst({ where: { id: body.lessonId, section: { courseId } } });
        if (!lesson) throw new BadRequestException('That lesson does not belong to this course');
        lessonId = lesson.id;
      }
      const asset = await this.storage.save({ file: this.src(file), category: 'RESOURCE', purpose: 'COURSE_RESOURCE', ownerId: user.id, entityType: 'Course', entityId: courseId });
      try {
        const created = await this.prisma.resource.create({
          data: { courseId, lessonId, name: (body?.title?.trim() || file.originalname).slice(0, 200), description: body?.description?.trim().slice(0, 1000) || null, assetId: asset.id, url: asset.url, category: 'COURSE_RESOURCE' },
        });
        return this.present(created, asset);
      } catch (err) {
        await this.storage.requestDeletion(asset.id); // the metadata row failed: schedule the stored file for removal
        throw err;
      }
    } finally {
      await cleanup(file);
    }
  }

  @Get('resources')
  async listResources(@Param('courseId') courseId: string, @CurrentUser() user: any) {
    await this.assertCanEdit(courseId, user);
    const rows = await this.prisma.resource.findMany({ where: { courseId }, orderBy: { createdAt: 'asc' } });
    const assets = await this.prisma.fileAsset.findMany({ where: { id: { in: rows.map((r) => r.assetId).filter(Boolean) as string[] } } });
    return rows.map((r) => this.present(r, assets.find((a) => a.id === r.assetId)));
  }

  @Patch('resources/:resourceId')
  async updateResource(@Param('courseId') courseId: string, @Param('resourceId') resourceId: string, @CurrentUser() user: any, @Body() body: { title?: string; description?: string }) {
    await this.assertCanEdit(courseId, user);
    const resource = await this.prisma.resource.findFirst({ where: { id: resourceId, courseId } });
    if (!resource) throw new NotFoundException('Resource not found');
    const title = body.title?.trim();
    if (body.title !== undefined && !title) throw new BadRequestException('A resource needs a title');
    const updated = await this.prisma.resource.update({ where: { id: resourceId }, data: { name: title?.slice(0, 200), description: body.description === undefined ? undefined : body.description.trim().slice(0, 1000) || null } });
    const asset = updated.assetId ? await this.prisma.fileAsset.findUnique({ where: { id: updated.assetId } }) : null;
    return this.present(updated, asset ?? undefined);
  }

  @Delete('resources/:resourceId')
  async deleteResource(@Param('courseId') courseId: string, @Param('resourceId') resourceId: string, @CurrentUser() user: any) {
    await this.assertCanEdit(courseId, user);
    const resource = await this.prisma.resource.findFirst({ where: { id: resourceId, courseId } });
    if (!resource) throw new NotFoundException('Resource not found');
    await this.prisma.$transaction(async (tx) => {
      await this.storage.requestDeletion(resource.assetId, tx);
      await tx.resource.delete({ where: { id: resourceId } });
    });
    return { success: true };
  }

  private present(r: { id: string; lessonId: string | null; name: string; description: string | null; assetId: string | null; createdAt: Date }, asset?: { id: string; isPublic: boolean; originalName: string; mimeType: string; sizeBytes: bigint; category: string }) {
    return {
      id: r.id,
      lessonId: r.lessonId,
      title: r.name,
      name: r.name,
      description: r.description,
      createdAt: r.createdAt,
      fileName: asset?.originalName ?? null,
      mimeType: asset?.mimeType ?? null,
      sizeBytes: asset ? Number(asset.sizeBytes) : null,
      previewUrl: asset ? this.fileUrls.urlFor(asset) : null,
      downloadUrl: asset ? this.fileUrls.urlFor(asset, { download: true }) : null,
    };
  }
}
