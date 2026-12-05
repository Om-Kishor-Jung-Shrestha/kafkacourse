'use client';

import { Suspense } from 'react';
import { CourseCatalogPage } from '@/features/courses';

export default function CoursesPage() {
  return (
    <Suspense fallback={<div className="container-x py-8"><div className="skeleton h-9 w-64" /></div>}>
      <CourseCatalogPage />
    </Suspense>
  );
}
