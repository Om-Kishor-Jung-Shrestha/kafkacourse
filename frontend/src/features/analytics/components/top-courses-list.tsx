'use client';
import { moneyPlain } from '@/shared/lib/format';
import type { CreatorAnalytics } from '../types/analytics.types';

/** Ranked list of the creator's best-selling courses. */
export function TopCoursesList({ courses }: { courses: CreatorAnalytics['topCourses'] }) {
  const list = courses ?? [];
  return (
    <section className="card p-6">
      <h2 className="font-bold text-lg mb-3">Top courses</h2>
      {list.length === 0 ? <p className="text-sm text-ink-muted">No data yet.</p> : (
        <ol className="space-y-3 text-sm">
          {list.map((c, i) => (
            <li key={c.id} className="flex items-start gap-3">
              <span className="w-6 h-6 bg-primary-soft text-primary text-xs font-bold inline-flex items-center justify-center shrink-0">{i + 1}</span>
              <div className="min-w-0"><p className="font-bold truncate">{c.title}</p><p className="text-xs text-ink-muted">{c.enrollments} enrolled • {moneyPlain(c.revenueCents)}</p></div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
