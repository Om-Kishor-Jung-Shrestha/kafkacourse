'use client';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/shared/components/ui';

export interface HeaderListItem {
  id: string;
  href: string;
  title: string;
  subtitle?: string;
  image?: ReactNode;
}

/** How many entries a header dropdown previews before offering "Show more". */
export const HEADER_PREVIEW_LIMIT = 3;

/**
 * Header icon + dropdown listing the first few entries (cart / wishlist), each removable, with a "Show more" link to the
 * full page when there are more than the preview limit. Open state is owned by the header so only one dropdown is open.
 */
export function HeaderListDropdown({
  label, icon, badgeClass, open, onToggle, onClose, items, emptyText, viewAllHref, viewAllLabel, removeLabel, onRemove, footer, className = '',
}: {
  label: string; icon: IconName; badgeClass: string; open: boolean; onToggle: () => void; onClose: () => void;
  items: HeaderListItem[]; emptyText: string; viewAllHref: string; viewAllLabel: string; removeLabel: string;
  onRemove: (id: string) => void; footer?: ReactNode; className?: string;
}) {
  const shown = items.slice(0, HEADER_PREVIEW_LIMIT);
  const more = items.length - shown.length;
  return (
    <div className={`relative ${className}`}>
      <button type="button" onClick={onToggle} aria-haspopup="true" aria-expanded={open} aria-label={`${label}${items.length ? `, ${items.length} item${items.length > 1 ? 's' : ''}` : ''}`} className="relative p-2.5 hover:bg-surface rounded-full">
        <Icon name={icon} size={22} />
        {items.length > 0 && <span className={`absolute top-1 right-0.5 min-w-[18px] h-[18px] px-1 text-white text-[10px] font-bold rounded-full inline-flex items-center justify-center ${badgeClass}`}>{items.length}</span>}
      </button>
      {open && (
        <div role="region" aria-label={`${label} preview`} className="absolute right-0 top-full mt-2 w-[340px] max-w-[92vw] bg-white border border-border shadow-pop animate-fadeIn z-50">
          <div className="px-4 py-3 border-b border-border font-bold flex justify-between items-center">
            {label}
            <Link href={viewAllHref} onClick={onClose} className="text-primary text-sm font-normal hover:underline">{viewAllLabel}</Link>
          </div>
          {items.length === 0 ? (
            <p className="p-6 text-sm text-ink-muted text-center">{emptyText}</p>
          ) : (
            <>
              <ul className="divide-y divide-border">
                {shown.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                    <Link href={i.href} onClick={onClose} className="flex items-center gap-3 flex-1 min-w-0">
                      {i.image && <span className="w-16 aspect-video shrink-0 overflow-hidden bg-gray-100">{i.image}</span>}
                      <span className="min-w-0"><span className="block text-sm font-bold line-clamp-2">{i.title}</span>{i.subtitle && <span className="block text-xs text-ink-muted mt-0.5">{i.subtitle}</span>}</span>
                    </Link>
                    <button type="button" onClick={() => onRemove(i.id)} aria-label={`${removeLabel} ${i.title}`} className="p-1.5 text-ink-muted hover:text-error shrink-0"><Icon name="close" size={16} /></button>
                  </li>
                ))}
              </ul>
              {more > 0 && (
                <Link href={viewAllHref} onClick={onClose} className="block text-center text-sm font-bold text-primary hover:bg-surface py-3 border-t border-border">Show more ({more} more)</Link>
              )}
            </>
          )}
          {footer && <div className="p-3 border-t border-border">{footer}</div>}
        </div>
      )}
    </div>
  );
}
