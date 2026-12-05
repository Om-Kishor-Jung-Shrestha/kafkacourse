'use client';
import { Suspense } from 'react';
import { useParams } from 'next/navigation';
import { PageSpinner } from '@/shared/components/feedback';
import { CoursePlayer } from '@/features/player';

export default function LearnPage() {
  const { enrollmentId } = useParams<{ enrollmentId: string }>();
  return <Suspense fallback={<PageSpinner />}><CoursePlayer source={{ mode: 'learn', enrollmentId }} /></Suspense>;
}
