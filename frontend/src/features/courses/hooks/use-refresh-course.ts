'use client';
import { useCallback } from 'react';
import { baseApi } from '@/infrastructure/api/base-api';
import { useAppDispatch } from '@/store/hooks';

/**
 * Re-fetches everything that depends on a course's content. Upload flows use XHR (for real progress), which RTK Query cannot
 * see — so after one finishes the component calls this to invalidate the cached course, curriculum, resources and readiness.
 */
export function useRefreshCourse() {
  const dispatch = useAppDispatch();
  return useCallback(() => {
    dispatch(baseApi.util.invalidateTags(['MyCourses', 'Resources', 'Readiness', 'Curriculum', 'Course', 'AdminCourses', 'CoursePlayer']));
  }, [dispatch]);
}
