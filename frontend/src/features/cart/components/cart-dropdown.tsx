'use client';
import Link from 'next/link';
import { CourseThumb } from '@/features/courses';
import { HeaderListDropdown } from '@/shared/components/layout/header-list-dropdown';
import { moneyPlain } from '@/shared/lib/format';
import { useCart } from '../hooks/use-cart';
import { cartSubtotal } from '../utils/cart-totals';

/** Header cart: preview of the first items (each removable), "Show more" → /cart, and a Checkout shortcut. */
export function CartDropdown({ open, onToggle, onClose }: { open: boolean; onToggle: () => void; onClose: () => void }) {
  const { cart, removeFromCart } = useCart();
  const total = cartSubtotal(cart);
  return (
    <HeaderListDropdown
      label="Shopping cart" icon="cart" badgeClass="bg-accent" open={open} onToggle={onToggle} onClose={onClose}
      items={cart.map((c) => ({ id: c.id, href: `/courses/${c.slug}`, title: c.title, subtitle: moneyPlain(c.priceCents), image: <CourseThumb course={c} /> }))}
      emptyText="Your cart is empty." viewAllHref="/cart" viewAllLabel="Go to cart" removeLabel="Remove from cart:" onRemove={(id) => removeFromCart(id)}
      footer={cart.length > 0 ? <div className="flex items-center justify-between gap-3"><span className="text-sm">Total <b>{moneyPlain(total)}</b></span><Link href="/checkout" onClick={onClose} className="btn-primary px-4 py-2 text-sm">Checkout</Link></div> : undefined}
    />
  );
}
