'use client';

import { Suspense } from 'react';
import { PageSpinner } from '@/shared/components/feedback';
import { AuthCallback } from '@/features/auth';

export default function AuthCallbackPage() {
  return <Suspense fallback={<PageSpinner />}><AuthCallback /></Suspense>;
}
