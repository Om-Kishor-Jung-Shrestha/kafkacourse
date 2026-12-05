'use client';
import { Icon, type IconName } from '@/shared/components/ui/icon';
import { assetUrl } from '@/infrastructure/api';
import { labelize } from '@/shared/lib/format';

const TILE: Record<string, { bg: string; icon: IconName }> = {
  programming: { bg: 'bg-teal-700', icon: 'layers' },
  'data-science': { bg: 'bg-sky-700', icon: 'trending' },
  design: { bg: 'bg-rose-600', icon: 'edit' },
  business: { bg: 'bg-amber-600', icon: 'bag' },
  marketing: { bg: 'bg-orange-600', icon: 'users' },
  music: { bg: 'bg-slate-700', icon: 'film' },
  health: { bg: 'bg-emerald-700', icon: 'heart' },
  other: { bg: 'bg-zinc-600', icon: 'book' },
};

export function CourseThumb({ course, className = '' }: { course: any; className?: string }) {
  const src = assetUrl(course?.thumbnailUrl);
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" className={`w-full h-full object-cover ${className}`} />;
  }
  const t = TILE[course?.category] ?? TILE.other;
  return (
    <div className={`w-full h-full ${t.bg} text-white/90 flex flex-col items-center justify-center gap-1 ${className}`}>
      <Icon name={t.icon} size={34} />
      <span className="text-[11px] font-bold uppercase tracking-widest opacity-80">{labelize(course?.category ?? 'course')}</span>
    </div>
  );
}

/* ───────── Misc ───────── */
