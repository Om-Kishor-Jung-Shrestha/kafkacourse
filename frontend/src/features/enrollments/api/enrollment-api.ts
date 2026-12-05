import { baseApi } from '@/infrastructure/api/base-api';
import type { Enrollment } from '../types/enrollment.types';

export const enrollmentApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getMyEnrollments: build.query<Enrollment[], void>({
      query: () => '/api/enrollments/me',
      providesTags: ['Enrollment'],
    }),
    enrollInCourse: build.mutation<Enrollment, string>({
      query: (courseId) => ({ url: `/api/enrollments/${courseId}/enroll`, method: 'POST' }),
      invalidatesTags: ['Enrollment', 'Cart'],
    }),
  }),
});

export const { useGetMyEnrollmentsQuery, useEnrollInCourseMutation } = enrollmentApi;
