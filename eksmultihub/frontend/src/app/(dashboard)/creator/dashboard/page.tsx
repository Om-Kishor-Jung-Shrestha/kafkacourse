'use client';

import { Suspense } from 'react';
import { PageSpinner } from '@/shared/components/feedback';
import { CreatorDashboardPage } from '@/features/creator';

export default function CreatorDashboard() {
  return <Suspense fallback={<PageSpinner />}><CreatorDashboardPage /></Suspense>;
}
