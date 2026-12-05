import { baseApi } from '@/infrastructure/api/base-api';

export const sectionApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    createSection: build.mutation<unknown, { courseId: string; title: string }>({
      query: ({ courseId, title }) => ({ url: `/api/courses/${courseId}/sections`, method: 'POST', body: { title } }),
      invalidatesTags: ['MyCourses', 'Readiness', 'Curriculum'],
    }),
    renameSection: build.mutation<unknown, { courseId: string; sectionId: string; title: string }>({
      query: ({ courseId, sectionId, title }) => ({ url: `/api/courses/${courseId}/sections/${sectionId}`, method: 'PATCH', body: { title } }),
      invalidatesTags: ['MyCourses', 'Curriculum'],
    }),
    deleteSection: build.mutation<unknown, { courseId: string; sectionId: string }>({
      query: ({ courseId, sectionId }) => ({ url: `/api/courses/${courseId}/sections/${sectionId}`, method: 'DELETE' }),
      invalidatesTags: ['MyCourses', 'Readiness', 'Curriculum', 'Resources'],
    }),
  }),
});

export const { useCreateSectionMutation, useRenameSectionMutation, useDeleteSectionMutation } = sectionApi;
