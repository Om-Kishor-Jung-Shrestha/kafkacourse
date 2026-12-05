'use client';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/shared/components/ui/icon';

export function StatCard({ label, value, icon, hint }: { label: string; value: ReactNode; icon?: IconName; hint?: string }) {
  return (
    <div className="card p-5 flex items-start gap-4">
      {icon && (
        <span className="w-10 h-10 bg-primary-soft text-primary inline-flex items-center justify-center shrink-0">
          <Icon name={icon} size={20} />
        </span>
      )}
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide text-ink-muted">{label}</p>
        <p className="text-2xl font-bold mt-0.5 truncate">{value}</p>
        {hint && <p className="text-xs text-ink-muted mt-0.5">{hint}</p>}
      </div>
    </div>
  );
}

/** Minimal dependency-free bar chart. */
