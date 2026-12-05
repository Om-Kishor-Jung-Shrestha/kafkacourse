import { baseApi } from '@/infrastructure/api/base-api';

export interface LessonCompletionResult { status?: string; completedLessonIds: string[]; [k: string]: any }

export const progressApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    setLessonCompleted: build.mutation<LessonCompletionResult, { enrollmentId: string; lessonId: string; completed: boolean }>({
      query: ({ enrollmentId, lessonId, completed }) => ({ url: `/api/enrollments/${enrollmentId}/lessons/${lessonId}/complete`, method: 'POST', body: { completed } }),
      // the player keeps its own optimistic state; only the learner's enrollment list (progress %) is refreshed
      invalidatesTags: ['Enrollment'],
    }),
  }),
});

export const { useSetLessonCompletedMutation } = progressApi;
