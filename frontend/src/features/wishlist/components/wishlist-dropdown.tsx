'use client';
import { CourseThumb } from '@/features/courses';
import { HeaderListDropdown } from '@/shared/components/layout/header-list-dropdown';
import { moneyPlain } from '@/shared/lib/format';
import { useWishlist } from '../hooks/use-wishlist';

/** Header wishlist: preview of the first saved courses (each removable) and "Show more" → /wishlist. */
export function WishlistDropdown({ open, onToggle, onClose, className }: { open: boolean; onToggle: () => void; onClose: () => void; className?: string }) {
  const { wishlist, removeFromWishlist } = useWishlist();
  return (
    <HeaderListDropdown
      className={className}
      label="Wishlist" icon="heart" badgeClass="bg-ink" open={open} onToggle={onToggle} onClose={onClose}
      items={wishlist.map((c) => ({ id: c.id, href: `/courses/${c.slug}`, title: c.title, subtitle: moneyPlain(c.priceCents), image: <CourseThumb course={c} /> }))}
      emptyText="Nothing saved yet — tap the heart on any course." viewAllHref="/wishlist" viewAllLabel="View wishlist" removeLabel="Remove from wishlist:" onRemove={(id) => removeFromWishlist(id)}
    />
  );
}
