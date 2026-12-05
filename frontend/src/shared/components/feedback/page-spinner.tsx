'use client';
import { Spinner } from '@/shared/components/ui/spinner';

export function PageSpinner() {
  return (
    <div className="flex justify-center py-24">
      <Spinner size={32} />
    </div>
  );
}
