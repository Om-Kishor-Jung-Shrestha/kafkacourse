import { baseApi } from '@/infrastructure/api/base-api';
import type { AdminCourseRow, Course, CourseSearchParams, CourseSearchResult, CreatorCourse } from '../types/course.types';

/** Query-string for /api/search/courses (undefined / empty values are dropped). */
export function toSearchQuery(p: CourseSearchParams): string {
  const qs = new URLSearchParams();
  Object.entries(p).forEach(([k, v]) => { if (v !== undefined && v !== '' && v !== null) qs.set(k, String(v)); });
  return qs.toString();
}

export const courseApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    // ── public catalog ──
    searchCourses: build.query<CourseSearchResult, CourseSearchParams>({
      query: (p) => `/api/search/courses?${toSearchQuery(p)}`,
      transformResponse: (r: Partial<CourseSearchResult> | null) => ({ data: r?.data ?? [], total: r?.total ?? 0 }),
      providesTags: ['Course'],
    }),
    getRecommendations: build.query<Course[], number | void>({
      query: (limit) => `/api/recommendations?limit=${limit ?? 12}`,
      providesTags: ['Course'],
    }),
    getCourseBySlug: build.query<Course, string>({
      query: (slug) => `/api/courses/${slug}`,
      providesTags: (_r, _e, slug) => [{ type: 'Course', id: slug }],
    }),
    /** Landing-page data for a course that is not public yet — only its creator / admins get a 200. */
    getCoursePreviewBySlug: build.query<Course, string>({
      query: (slug) => `/api/courses/${slug}/preview`,
      providesTags: (_r, _e, slug) => [{ type: 'Course', id: slug }],
    }),

    // ── creator: "My courses" ──
    getMyCourses: build.query<CreatorCourse[], void>({
      query: () => '/api/courses/mine/list',
      providesTags: ['MyCourses'],
    }),
    createCourse: build.mutation<Course, Record<string, unknown>>({
      query: (body) => ({ url: '/api/courses', method: 'POST', body }),
      invalidatesTags: ['MyCourses'],
    }),
    updateCourse: build.mutation<Course, { id: string; body: Record<string, unknown> }>({
      query: ({ id, body }) => ({ url: `/api/courses/${id}`, method: 'PATCH', body }),
      invalidatesTags: ['MyCourses', 'Course', 'Readiness'],
    }),
    submitCourse: build.mutation<unknown, string>({
      query: (id) => ({ url: `/api/courses/${id}/submit`, method: 'POST' }),
      invalidatesTags: ['MyCourses', 'AdminCourses', 'Readiness'],
    }),
    /** "Unpublish": the backend archives the course (status ARCHIVED). */
    unpublishCourse: build.mutation<unknown, string>({
      query: (id) => ({ url: `/api/courses/${id}/archive`, method: 'PATCH' }),
      invalidatesTags: ['MyCourses', 'AdminCourses', 'Course'],
    }),
    getCourseReadiness: build.query<{ ready: boolean; issues: { tab: string; field?: string; message: string }[]; warnings?: { tab: string; field?: string; message: string }[] }, string>({
      query: (id) => `/api/courses/${id}/readiness`,
      providesTags: ['Readiness'],
    }),

    // ── admin ──
    getAdminCourses: build.query<AdminCourseRow[], string | void>({
      query: (status) => `/api/admin/courses${status ? `?status=${status}` : ''}`,
      providesTags: ['AdminCourses'],
    }),
    getPendingCourses: build.query<any[], void>({
      query: () => '/api/admin/courses/pending',
      providesTags: ['AdminCourses'],
    }),
    approveCourse: build.mutation<unknown, string>({
      query: (id) => ({ url: `/api/admin/courses/${id}/approve`, method: 'PATCH' }),
      invalidatesTags: ['AdminCourses', 'MyCourses', 'Course'],
    }),
    rejectCourse: build.mutation<unknown, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ url: `/api/admin/courses/${id}/reject`, method: 'PATCH', body: { reason } }),
      invalidatesTags: ['AdminCourses', 'MyCourses'],
    }),
  }),
});

export const {
  useSearchCoursesQuery, useGetRecommendationsQuery, useGetCourseBySlugQuery, useGetCoursePreviewBySlugQuery,
  useGetMyCoursesQuery, useCreateCourseMutation, useUpdateCourseMutation, useSubmitCourseMutation, useUnpublishCourseMutation,
  useGetCourseReadinessQuery, useGetAdminCoursesQuery, useGetPendingCoursesQuery, useApproveCourseMutation, useRejectCourseMutation,
} = courseApi;
