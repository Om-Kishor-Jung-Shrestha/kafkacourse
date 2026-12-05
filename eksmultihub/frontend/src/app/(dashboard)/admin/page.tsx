'use client';

import { Suspense } from 'react';
import { PageSpinner } from '@/shared/components/feedback';
import { AdminPage } from '@/features/admin';

export default function Admin() {
  return <Suspense fallback={<PageSpinner />}><AdminPage /></Suspense>;
}
