'use client';
import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { PageSpinner } from '@/shared/components/feedback';
import { CoursePlayer } from '@/features/player';

/** Course preview for the course's creator and for admins / super admins — the same player students use, without progress. */
export default function PreviewCoursePage() {
  const { courseId } = useParams<{ courseId: string }>();
  return <Suspense fallback={<PageSpinner />}><CoursePlayer source={{ mode: 'preview', courseId }} /></Suspense>;
}
