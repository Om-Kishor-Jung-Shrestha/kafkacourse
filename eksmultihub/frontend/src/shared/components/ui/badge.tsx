'use client';
import type { ReactNode } from 'react';
import { labelize } from '@/shared/lib/format';

export function Badge({ children, tone = 'gray' }: { children: ReactNode; tone?: 'gray' | 'teal' | 'amber' | 'red' | 'green' | 'dark' }) {
  const tones = {
    gray: 'bg-gray-100 text-ink',
    teal: 'bg-primary-soft text-primary',
    amber: 'bg-amber-100 text-amber-900',
    red: 'bg-red-100 text-red-800',
    green: 'bg-green-100 text-green-800',
    dark: 'bg-ink text-white',
  };
  return <span className={`inline-block px-2 py-0.5 text-xs font-bold ${tones[tone]}`}>{children}</span>;
}

export function StatusBadge({ status }: { status?: string | null }) {
  if (!status) return <Badge tone="gray">Unknown</Badge>;
  const tone: Record<string, any> = {
    PUBLISHED: 'green', ACTIVE: 'green', COMPLETED: 'green', PROCESSED: 'green',
    DRAFT: 'gray', PENDING: 'amber', PENDING_REVIEW: 'amber', SUSPENDED: 'amber',
    REJECTED: 'red', BANNED: 'red', FAILED: 'red', REFUNDED: 'red', ARCHIVED: 'gray',
  };
  return <Badge tone={tone[status] ?? 'gray'}>{labelize(status)}</Badge>;
}
