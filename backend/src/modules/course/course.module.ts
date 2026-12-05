import { Module } from '@nestjs/common';
import { CourseController } from './course.controller';
import { CourseMediaController } from './course-media.controller';
import { CreateCourseHandler } from './commands/create-course.handler';
import { SubmitCourseHandler } from './commands/submit-course.handler';
import { ApproveRejectCourseHandler } from './commands/approve-reject-course.handler';
import { GetCourseCatalogHandler } from './queries/get-course-catalog.handler';
import { GetCourseDetailHandler } from './queries/get-course-detail.handler';
import { GetCoursePlayerHandler } from './queries/get-course-player.handler';

@Module({
  controllers: [CourseController, CourseMediaController],
  providers: [CreateCourseHandler, SubmitCourseHandler, ApproveRejectCourseHandler, GetCourseCatalogHandler, GetCourseDetailHandler, GetCoursePlayerHandler],
})
export class CourseModule {}
