'use client';
import Link from 'next/link';
import { CourseCard } from '@/features/courses';
import { useCart } from '@/features/cart';
import { useWishlist } from '../hooks/use-wishlist';
import { EmptyState, PageSpinner } from '@/shared/components/feedback';
import { PageHeader } from '@/shared/components/ui';
import { useRequireAuth } from '@/features/auth';
export function WishlistPage() {
  const { allowed } = useRequireAuth();
  const { wishlist, ready, removeFromWishlist } = useWishlist();
  const { inCart, addToCart, ready: cartReady } = useCart();
  if (!allowed || !ready || !cartReady) return <PageSpinner />;

  return (
    <div className="container-x py-10">
      <PageHeader title="Wishlist" subtitle={wishlist.length ? `${wishlist.length} course${wishlist.length === 1 ? '' : 's'} saved for later` : undefined} />
      {wishlist.length === 0 ? (
        <EmptyState icon="heart" title="Your wishlist is empty" text="Tap the heart on any course to save it here." action={<Link href="/courses" className="btn-dark">Browse courses</Link>} />
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-8">
          {wishlist.map((c) => (
            <div key={c.id}>
              <CourseCard course={c} />
              <div className="flex gap-2 mt-3">
                {inCart(c.id)
                  ? <Link href="/cart" className="btn-outline flex-1">Go to cart</Link>
                  : <button onClick={() => addToCart(c.id)} className="btn-primary flex-1">Add to cart</button>}
                <button onClick={() => removeFromWishlist(c.id)} className="btn-outline" aria-label={`Remove ${c.title} from wishlist`}>Remove</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
