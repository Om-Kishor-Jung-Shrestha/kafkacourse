'use client';
import { useRequireAuth } from '@/features/auth';
import { CourseWorkspace } from '@/features/creator';

export default function NewCoursePage() {
  const { allowed } = useRequireAuth(['CREATOR', 'ADMIN']);
  if (!allowed) return null;
  return <CourseWorkspace />;
}
