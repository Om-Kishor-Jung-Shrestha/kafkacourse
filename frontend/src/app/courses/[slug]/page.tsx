'use client';

import { Suspense } from 'react';
import { PageSpinner } from '@/shared/components/feedback';
import { CourseDetailPage } from '@/features/courses';

export default function CourseDetailRoute() {
  return <Suspense fallback={<PageSpinner />}><CourseDetailPage /></Suspense>;
}
