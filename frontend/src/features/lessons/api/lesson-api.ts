import { baseApi } from '@/infrastructure/api/base-api';
import type { ResourceRow, SaveLessonBody } from '../types/lesson.types';

const lessonUrl = (courseId: string, sectionId: string, lessonId?: string) =>
  `/api/courses/${courseId}/sections/${sectionId}/lessons${lessonId ? `/${lessonId}` : ''}`;

export const lessonApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    createLesson: build.mutation<{ id: string }, { courseId: string; sectionId: string; body: SaveLessonBody }>({
      query: ({ courseId, sectionId, body }) => ({ url: lessonUrl(courseId, sectionId), method: 'POST', body }),
      invalidatesTags: ['MyCourses', 'Readiness', 'Curriculum'],
    }),
    updateLesson: build.mutation<{ id: string }, { courseId: string; sectionId: string; lessonId: string; body: SaveLessonBody }>({
      query: ({ courseId, sectionId, lessonId, body }) => ({ url: lessonUrl(courseId, sectionId, lessonId), method: 'PATCH', body }),
      invalidatesTags: ['MyCourses', 'Readiness', 'Curriculum', 'CoursePlayer'],
    }),
    deleteLesson: build.mutation<unknown, { courseId: string; sectionId: string; lessonId: string }>({
      query: ({ courseId, sectionId, lessonId }) => ({ url: lessonUrl(courseId, sectionId, lessonId), method: 'DELETE' }),
      invalidatesTags: ['MyCourses', 'Readiness', 'Curriculum', 'Resources'],
    }),
    removeLessonVideo: build.mutation<unknown, { courseId: string; sectionId: string; lessonId: string }>({
      query: ({ courseId, sectionId, lessonId }) => ({ url: `${lessonUrl(courseId, sectionId, lessonId)}/video`, method: 'DELETE' }),
      invalidatesTags: ['MyCourses', 'Readiness', 'Curriculum', 'CoursePlayer'],
    }),

    // ── resources (course-level and lesson-level files) ──
    getCourseResources: build.query<ResourceRow[], string>({
      query: (courseId) => `/api/courses/${courseId}/resources`,
      providesTags: ['Resources'],
    }),
    updateResource: build.mutation<unknown, { courseId: string; resourceId: string; title: string; description: string }>({
      query: ({ courseId, resourceId, ...body }) => ({ url: `/api/courses/${courseId}/resources/${resourceId}`, method: 'PATCH', body }),
      invalidatesTags: ['Resources'],
    }),
    deleteResource: build.mutation<unknown, { courseId: string; resourceId: string }>({
      query: ({ courseId, resourceId }) => ({ url: `/api/courses/${courseId}/resources/${resourceId}`, method: 'DELETE' }),
      invalidatesTags: ['Resources'],
    }),
  }),
});

export const {
  useCreateLessonMutation, useUpdateLessonMutation, useDeleteLessonMutation, useRemoveLessonVideoMutation,
  useGetCourseResourcesQuery, useUpdateResourceMutation, useDeleteResourceMutation,
} = lessonApi;
