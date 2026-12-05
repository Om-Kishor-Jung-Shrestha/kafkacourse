'use client';
import { Icon } from '@/shared/components/ui/icon';

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="border border-red-200 bg-red-50 text-red-800 px-4 py-3 text-sm flex items-center justify-between gap-4">
      <span className="flex items-center gap-2"><Icon name="alert" size={18} />{message}</span>
      {onRetry && <button onClick={onRetry} className="font-bold underline">Retry</button>}
    </div>
  );
}
