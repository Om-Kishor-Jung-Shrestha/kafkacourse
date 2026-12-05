import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { CourseMapper } from '../../../common/mappers/course.mapper';
import { courseData } from '../course-fields';

@Injectable()
export class CreateCourseHandler {
  constructor(private prisma: PrismaService) {}

  /** Creates a DRAFT. Only the title is required — the rest is filled in (and validated) in the Creator Studio before submission. */
  async execute(creatorId: string, dto: Record<string, any> & { title: string }) {
    const baseSlug = this.slugify(dto.title) || 'course';
    let slug = baseSlug;
    let suffix = 1;
    while (await this.prisma.course.findUnique({ where: { slug } })) slug = `${baseSlug}-${suffix++}`;

    const data = courseData(dto);
    const course = await this.prisma.$transaction(async (tx) => {
      const created = await tx.course.create({
        data: {
          creatorId,
          slug,
          status: 'DRAFT',
          title: dto.title.trim(),
          description: data.description ?? '',
          priceCents: data.priceCents ?? 0,
          level: data.level ?? 'BEGINNER',
          category: data.category ?? 'programming',
          language: data.language ?? 'en',
          tags: data.tags ?? [],
          ...data,
        },
      });
      await tx.outboxEvent.create({
        data: { aggregateType: 'Course', aggregateId: created.id, eventType: 'CourseCreatedEvent', payload: { courseId: created.id, creatorId, title: created.title, slug }, topic: 'course.created', component: 'durable' },
      });
      return created;
    });
    return CourseMapper.toDto(course);
  }

  private slugify(s: string): string {
    return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }
}
