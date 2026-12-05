import type { IconName } from '@/shared/components/ui';

export type MenuItem = {
  href: string;
  label: string;
  icon: IconName;
  badge?: number;
  /** match only the exact path (not its sub-paths) */
  exact?: boolean;
  /** for tabbed pages: the page path and the `?tab=` value this item selects */
  path?: string;
  tab?: string;
  defaultTab?: string;
};
export type MenuGroup = { title: string; items: MenuItem[] };

/** Which header dropdown is open (only one at a time). */
export type HeaderMenuId = 'user' | 'bell' | 'cats' | 'cart' | 'wishlist' | null;
