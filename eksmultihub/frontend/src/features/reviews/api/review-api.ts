import { baseApi } from '@/infrastructure/api/base-api';
import type { Review, ReviewEligibility, ReviewPage, ReviewSort } from '../types/review.types';

const courseTags = (courseId: string) => ['Review', { type: 'Review' as const, id: courseId }, 'Course', { type: 'Course' as const, id: courseId }] as any;

export const reviewApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getCourseReviews: build.query<ReviewPage, { courseId: string; page?: number; pageSize?: number; sort?: ReviewSort }>({
      query: ({ courseId, page = 1, pageSize = 10, sort = 'newest' }) => ({ url: `/api/courses/${courseId}/reviews`, params: { page, pageSize, sort } }),
      providesTags: (_r, _e, a) => [{ type: 'Review', id: a.courseId }],
    }),
    getMyReview: build.query<{ review: Review | null }, string>({
      query: (courseId) => `/api/courses/${courseId}/reviews/mine`,
      providesTags: (_r, _e, courseId) => [{ type: 'Review', id: courseId }],
    }),
    getReviewEligibility: build.query<ReviewEligibility, string>({
      query: (courseId) => `/api/courses/${courseId}/reviews/eligibility`,
      providesTags: (_r, _e, courseId) => [{ type: 'Review', id: courseId }, 'Enrollment'] as any,
    }),
    createReview: build.mutation<Review, { courseId: string; rating: number; comment?: string }>({
      query: (body) => ({ url: '/api/reviews', method: 'POST', body }),
      invalidatesTags: (_r, _e, a) => courseTags(a.courseId),
    }),
    updateReview: build.mutation<Review, { id: string; courseId: string; rating?: number; comment?: string | null }>({
      query: ({ id, courseId: _courseId, ...body }) => ({ url: `/api/reviews/${id}`, method: 'PATCH', body }),
      invalidatesTags: (_r, _e, a) => courseTags(a.courseId),
    }),
    deleteReview: build.mutation<{ deleted: boolean }, { id: string; courseId: string }>({
      query: ({ id }) => ({ url: `/api/reviews/${id}`, method: 'DELETE' }),
      invalidatesTags: (_r, _e, a) => courseTags(a.courseId),
    }),
  }),
});

export const { useGetCourseReviewsQuery, useGetMyReviewQuery, useGetReviewEligibilityQuery, useCreateReviewMutation, useUpdateReviewMutation, useDeleteReviewMutation } = reviewApi;
