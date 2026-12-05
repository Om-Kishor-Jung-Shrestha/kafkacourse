'use client';

import { Suspense } from 'react';
import { PageSpinner } from '@/shared/components/feedback';
import { CheckoutSuccessPage } from '@/features/payments';

export default function CheckoutSuccess() {
  return <Suspense fallback={<PageSpinner />}><CheckoutSuccessPage /></Suspense>;
}
