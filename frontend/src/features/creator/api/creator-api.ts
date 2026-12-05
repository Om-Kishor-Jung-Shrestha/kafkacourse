import { baseApi } from '@/infrastructure/api/base-api';

/** Studio-only endpoints (everything about courses in general lives in features/courses/api). */
export const creatorApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    removePromoVideo: build.mutation<unknown, string>({
      query: (courseId) => ({ url: `/api/courses/${courseId}/promo-video`, method: 'DELETE' }),
      invalidatesTags: ['MyCourses', 'Course', 'Readiness'],
    }),
  }),
});

export const { useRemovePromoVideoMutation } = creatorApi;
