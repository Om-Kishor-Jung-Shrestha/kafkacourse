'use client';
import Link from 'next/link';
import { useState } from 'react';
import { useAuth, useLogout } from '@/features/auth';

import { CartDropdown, useCart } from '@/features/cart';

import { useWishlist, WishlistDropdown } from '@/features/wishlist';

import { Icon } from '@/shared/components/ui';
import { dashboardHomeFor, isCreatorRole } from '@/shared/constants/roles';
import { CATEGORIES, labelize } from '@/shared/lib/format';
import { AccountMenu } from './account-menu';
import { useHeaderMenu } from '../hooks/use-header-menu';
import { HeaderSearch } from './header-search';
import { NotificationBell } from './notification-bell';

/** The global header — rendered on EVERY page, including the signed-in dashboards. */
export function SiteHeader() {
  const { user, ready } = useAuth();
  const { count: cartCount } = useCart();
  const { count: wishCount } = useWishlist();
  const logout = useLogout();
  const { menu, toggle, close, containerRef: menuRef } = useHeaderMenu();
  const [mobile, setMobile] = useState(false);
  const isCreator = !!user && isCreatorRole(user.role);

  return (
    <header className="sticky top-0 z-50 bg-white border-b border-border shadow-[0_2px_4px_rgba(0,0,0,.06)]">
      <div className="container-x h-[72px] flex items-center gap-4" ref={menuRef}>
        <button className="lg:hidden p-2 -ml-2" onClick={() => setMobile(true)} aria-label="Open menu"><Icon name="menu" size={24} /></button>

        <Link href="/" className="flex items-center gap-2 shrink-0">
          <span className="w-8 h-8 bg-primary text-white inline-flex items-center justify-center font-bold">M</span>
          <span className="text-xl font-bold tracking-tight hidden sm:inline">MultiHub</span>
        </Link>

        <div className="relative hidden lg:block">
          <button onClick={() => toggle('cats')} className="text-sm px-3 py-2 hover:text-primary" aria-expanded={menu === 'cats'}>Categories</button>
          {menu === 'cats' && (
            <div className="absolute left-0 top-full mt-2 w-60 bg-white border border-border shadow-pop py-2 animate-fadeIn">
              {CATEGORIES.map((c) => (
                <Link key={c} href={`/courses?category=${c}`} onClick={close} className="flex items-center justify-between px-4 py-2 text-sm hover:bg-surface hover:text-primary">{labelize(c)}<Icon name="right" size={14} /></Link>
              ))}
            </div>
          )}
        </div>

        <HeaderSearch onSubmitted={() => setMobile(false)} />

        <nav className="hidden lg:flex items-center gap-1 text-sm">
          {ready && user ? (
            <>
              {isCreator ? <Link href="/creator/dashboard" className="px-3 py-2 hover:text-primary">Creator Studio</Link> : <Link href="/teach" className="px-3 py-2 hover:text-primary">Teach on MultiHub</Link>}
              <Link href="/dashboard" className="px-3 py-2 hover:text-primary">My learning</Link>
            </>
          ) : (
            ready && <Link href="/teach" className="px-3 py-2 hover:text-primary">Teach on MultiHub</Link>
          )}
        </nav>

        {ready && user ? (
          <div className="flex items-center gap-1">
            <WishlistDropdown className="hidden sm:block" open={menu === 'wishlist'} onToggle={() => toggle('wishlist')} onClose={close} />
            <CartDropdown open={menu === 'cart'} onToggle={() => toggle('cart')} onClose={close} />
            <NotificationBell open={menu === 'bell'} onToggle={() => toggle('bell')} onClose={close} />
            <AccountMenu user={user} open={menu === 'user'} onToggle={() => toggle('user')} onClose={close} />
          </div>
        ) : (
          ready && (
            <div className="flex items-center gap-2">
              <CartDropdown open={menu === 'cart'} onToggle={() => toggle('cart')} onClose={close} />
              <Link href="/login" className="btn-outline hidden sm:inline-flex">Log in</Link>
              <Link href="/register" className="btn-dark">Sign up</Link>
            </div>
          )
        )}
      </div>

      {mobile && (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-label="Site menu">
          <div className="absolute inset-0 bg-ink/60" onClick={() => setMobile(false)} />
          <aside className="absolute left-0 top-0 bottom-0 w-[300px] max-w-[85vw] bg-white overflow-y-auto animate-fadeIn">
            <div className="flex items-center justify-between p-4 border-b border-border">
              <span className="font-bold text-lg">Menu</span>
              <button onClick={() => setMobile(false)} aria-label="Close menu"><Icon name="close" /></button>
            </div>
            <div className="p-2">
              {user ? (
                <>
                  <MenuLink href={dashboardHomeFor(user.role)} onClick={() => setMobile(false)}>Dashboard</MenuLink>
                  <MenuLink href="/cart" onClick={() => setMobile(false)}>My cart{cartCount > 0 && ` (${cartCount})`}</MenuLink>
                  <MenuLink href="/wishlist" onClick={() => setMobile(false)}>Wishlist{wishCount > 0 && ` (${wishCount})`}</MenuLink>
                </>
              ) : (
                <>
                  <MenuLink href="/login" onClick={() => setMobile(false)}>Log in</MenuLink>
                  <MenuLink href="/register" onClick={() => setMobile(false)}>Sign up</MenuLink>
                  <MenuLink href="/teach" onClick={() => setMobile(false)}>Teach on MultiHub</MenuLink>
                </>
              )}
              <p className="px-4 pt-4 pb-1 text-xs font-bold uppercase tracking-wide text-ink-muted">Categories</p>
              {CATEGORIES.map((c) => <MenuLink key={c} href={`/courses?category=${c}`} onClick={() => setMobile(false)}>{labelize(c)}</MenuLink>)}
              {user && <button onClick={logout} className="w-full text-left px-4 py-2.5 text-sm hover:bg-surface mt-2 border-t border-border">Log out</button>}
            </div>
          </aside>
        </div>
      )}
    </header>
  );
}

function MenuLink({ href, children, onClick }: { href: string; children: React.ReactNode; onClick?: () => void }) {
  return <Link href={href} onClick={onClick} className="block px-4 py-2.5 text-sm hover:bg-surface hover:text-primary">{children}</Link>;
}
