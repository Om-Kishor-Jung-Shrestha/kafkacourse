'use client';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useGetSearchSuggestionsQuery } from '../api/navigation-api';
import { useClickOutside } from '@/shared/hooks/use-click-outside';
import { useDebounced } from '@/shared/hooks/use-debounced';
import { Icon } from '@/shared/components/ui';

/** Header search box with live title suggestions (debounced, from /api/search/suggestions). */
export function HeaderSearch({ onSubmitted }: { onSubmitted?: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [showSug, setShowSug] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const dq = useDebounced(q.trim(), 200);
  const { data: suggestions = [] } = useGetSearchSuggestionsQuery(dq, { skip: dq.length < 2 });
  useClickOutside(ref, () => setShowSug(false));

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setShowSug(false);
    onSubmitted?.();
    router.push(q.trim() ? `/courses?q=${encodeURIComponent(q.trim())}` : '/courses');
  }

  return (
    <div className="flex-1 relative" ref={ref}>
      <form onSubmit={submit} role="search" className="flex items-center border border-ink bg-surface rounded-full px-4 h-12 focus-within:bg-white focus-within:ring-2 focus-within:ring-primary/30">
        <Icon name="search" size={18} className="text-ink-muted" />
        <input value={q} onChange={(e) => { setQ(e.target.value); setShowSug(true); }} onFocus={() => setShowSug(true)} placeholder="Search for anything" aria-label="Search courses" className="flex-1 bg-transparent outline-none px-3 text-sm" />
      </form>
      {showSug && dq.length >= 2 && suggestions.length > 0 && (
        <ul className="absolute left-0 right-0 top-full mt-1 bg-white border border-border shadow-pop z-10 animate-fadeIn">
          {suggestions.map((s) => (
            <li key={s.id}>
              <Link href={`/courses/${s.slug}`} onClick={() => { setShowSug(false); setQ(''); }} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface">
                <Icon name="search" size={16} className="text-ink-muted" />{s.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
