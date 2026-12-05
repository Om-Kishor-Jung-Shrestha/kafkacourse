'use client';
import { useParams } from 'next/navigation';
import { useRequireAuth } from '@/features/auth';
import { CourseWorkspace } from '@/features/creator';

export default function ManageCoursePage() {
  const { id } = useParams<{ id: string }>();
  const { allowed } = useRequireAuth(['CREATOR', 'ADMIN']);
  if (!allowed) return null;
  return <CourseWorkspace courseId={id} />;
}
