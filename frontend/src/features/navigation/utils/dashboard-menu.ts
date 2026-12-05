import { isAdminRole, isCreatorRole, isSuperAdminRole } from '@/shared/constants/roles';

import type { MenuGroup, MenuItem } from '../types/navigation.types';
export type { MenuGroup, MenuItem } from '../types/navigation.types';

/**
 * The role-aware dashboard sidebar.
 *   everyone        → My account
 *   CREATOR / ADMIN / SUPERADMIN → Teaching (the full Creator Studio: courses, sales, payouts, new course, coupons)
 *   ADMIN / SUPERADMIN           → Administration (console tabs, incl. every course with preview)
 *   SUPERADMIN                   → Super Admin (platform settings)
 * Admins and super admins therefore keep every creator feature in addition to their own.
 */
export function menuFor(user: { role?: string } | null | undefined, unread: number): MenuGroup[] {
  const groups: MenuGroup[] = [
    {
      title: 'My account',
      items: [
        { href: '/dashboard', label: 'Dashboard', icon: 'dashboard', exact: true },
        { href: '/my-courses', label: 'My Courses', icon: 'book' },
        { href: '/recommendations', label: 'Recommendations', icon: 'rocket' },
        { href: '/purchases', label: 'My Orders', icon: 'bag' },
        { href: '/profile', label: 'Profile', icon: 'user' },
        { href: '/notifications', label: 'Notifications', icon: 'bell', badge: unread },
      ],
    },
  ];
  if (isCreatorRole(user?.role)) {
    groups.push({
      title: 'Teaching',
      items: [
        { href: '/creator/dashboard', label: 'Creator Studio', icon: 'layers', path: '/creator/dashboard', tab: 'courses', defaultTab: 'courses' },
        { href: '/creator/dashboard?tab=sales', label: 'Sales', icon: 'dollar', path: '/creator/dashboard', tab: 'sales', defaultTab: 'courses' },
        { href: '/creator/dashboard?tab=payouts', label: 'Payouts', icon: 'card', path: '/creator/dashboard', tab: 'payouts', defaultTab: 'courses' },
        { href: '/creator/courses/new', label: 'New course', icon: 'plus' },
        { href: '/creator/coupons', label: 'Coupons', icon: 'tag' },
      ],
    });
  }
  if (isAdminRole(user?.role)) {
    groups.push({
      title: 'Administration',
      items: [
        { href: '/admin', label: 'Overview', icon: 'shield', path: '/admin', tab: 'overview', defaultTab: 'overview' },
        { href: '/admin?tab=courses', label: 'Courses & approvals', icon: 'checkCircle', path: '/admin', tab: 'courses', defaultTab: 'overview' },
        { href: '/admin?tab=users', label: 'Users', icon: 'users', path: '/admin', tab: 'users', defaultTab: 'overview' },
        { href: '/admin?tab=payouts', label: 'Payouts', icon: 'dollar', path: '/admin', tab: 'payouts', defaultTab: 'overview' },
        { href: '/creator/coupons', label: 'Platform coupons', icon: 'tag' },
        { href: '/admin?tab=storage', label: 'Storage', icon: 'upload', path: '/admin', tab: 'storage', defaultTab: 'overview' },
      ],
    });
    if (isSuperAdminRole(user?.role)) {
      groups.push({ title: 'Super Admin', items: [{ href: '/superadmin', label: 'Platform settings', icon: 'settings' }] });
    }
  }
  return groups;
}

/** Whether a menu item is the current page (tabbed items compare the `?tab=` value too). */
export function isMenuItemActive(item: MenuItem, pathname: string, tab: string | null): boolean {
  if (item.tab) return pathname === item.path && (tab ?? item.defaultTab) === item.tab;
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + '/');
}
