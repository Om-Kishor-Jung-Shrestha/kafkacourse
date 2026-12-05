'use client';
import { assetUrl } from '@/infrastructure/api';
import { initials } from '@/shared/lib/format';

export function Avatar({ user, size = 32, className = '' }: { user: any; size?: number; className?: string }) {
  const src = assetUrl(user?.avatarUrl);
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" width={size} height={size} className={`rounded-full object-cover shrink-0 ${className}`} style={{ width: size, height: size }} />
  ) : (
    <span
      className={`rounded-full bg-ink text-white inline-flex items-center justify-center font-bold shrink-0 ${className}`}
      style={{ width: size, height: size, fontSize: size * 0.4 }}
      aria-hidden="true"
    >
      {initials(user)}
    </span>
  );
}

/* ───────── Course thumbnail (flat colour tiles — no gradients, RULE-21) ───────── */
