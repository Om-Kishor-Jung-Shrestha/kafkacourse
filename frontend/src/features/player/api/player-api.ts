import { baseApi } from '@/infrastructure/api/base-api';
import type { PlayerData } from '../types/player.types';

export const playerApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    /** Learner player: authorised by an ACTIVE enrollment owned by the caller. */
    getLearnData: build.query<PlayerData, string>({
      query: (enrollmentId) => `/api/enrollments/${enrollmentId}/learn`,
      providesTags: (_r, _e, id) => [{ type: 'CoursePlayer', id: `learn-${id}` }],
    }),
    /** Staff / creator preview: authorised by course ownership or an ADMIN / SUPERADMIN role. Same shape, no progress. */
    getPreviewData: build.query<PlayerData, string>({
      query: (courseId) => `/api/courses/${courseId}/player`,
      providesTags: (_r, _e, id) => [{ type: 'CoursePlayer', id: `preview-${id}` }, 'CoursePlayer'],
    }),
  }),
});

export const { useGetLearnDataQuery, useGetPreviewDataQuery } = playerApi;
