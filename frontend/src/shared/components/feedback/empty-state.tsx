'use client';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/shared/components/ui/icon';

export function EmptyState({ icon = 'book', title, text, action }: { icon?: IconName; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="border border-dashed border-border py-14 px-6 text-center">
      <Icon name={icon} size={36} className="mx-auto text-ink-muted" />
      <h3 className="font-bold text-lg mt-3">{title}</h3>
      {text && <p className="text-ink-muted text-sm mt-1 max-w-md mx-auto">{text}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
