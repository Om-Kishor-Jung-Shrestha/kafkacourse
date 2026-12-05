'use client';
import Link from 'next/link';
import { Icon } from '@/shared/components/ui/icon';

export function Breadcrumb({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="flex items-center flex-wrap gap-1.5 text-sm">
      {items.map((it, i) => (
        <span key={i} className="inline-flex items-center gap-1.5">
          {it.href ? <Link href={it.href} className="text-primary font-bold hover:underline">{it.label}</Link> : <span className="opacity-90">{it.label}</span>}
          {i < items.length - 1 && <Icon name="right" size={14} className="opacity-60" />}
        </span>
      ))}
    </nav>
  );
}
