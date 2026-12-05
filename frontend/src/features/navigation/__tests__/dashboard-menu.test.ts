import { dashboardHomeFor } from '@/shared/constants/roles';
import { isDashboardPath } from '../utils/dashboard-paths';
import { isMenuItemActive, menuFor } from '../utils/dashboard-menu';

const titles = (role?: string) => menuFor({ role }, 0).map((g) => g.title);
const labels = (role: string, group: string) => menuFor({ role }, 0).find((g) => g.title === group)?.items.map((i) => i.label) ?? [];

describe('dashboardHomeFor', () => {
  it.each([['SUPERADMIN', '/superadmin'], ['ADMIN', '/admin'], ['CREATOR', '/creator/dashboard'], ['USER', '/dashboard'], [undefined, '/dashboard']])('%s → %s', (role, href) => expect(dashboardHomeFor(role)).toBe(href));
});

describe('menuFor — the role-aware sidebar', () => {
  it('a learner sees only "My account"', () => expect(titles('USER')).toEqual(['My account']));
  it('a creator also gets the full "Teaching" group', () => {
    expect(titles('CREATOR')).toEqual(['My account', 'Teaching']);
    expect(labels('CREATOR', 'Teaching')).toEqual(['Creator Studio', 'Sales', 'Payouts', 'New course', 'Coupons']);
  });
  it('an ADMIN keeps every creator feature and adds Administration (incl. course approvals)', () => {
    expect(titles('ADMIN')).toEqual(['My account', 'Teaching', 'Administration']);
    expect(labels('ADMIN', 'Teaching')).toContain('Sales');
    expect(labels('ADMIN', 'Administration')).toEqual(expect.arrayContaining(['Overview', 'Courses & approvals', 'Users', 'Payouts', 'Storage']));
  });
  it('a SUPERADMIN has creator + admin features and the Super Admin group', () => {
    expect(titles('SUPERADMIN')).toEqual(['My account', 'Teaching', 'Administration', 'Super Admin']);
    expect(labels('SUPERADMIN', 'Teaching')).toEqual(labels('CREATOR', 'Teaching'));
  });
  it('only super admins see Super Admin', () => expect(titles('ADMIN')).not.toContain('Super Admin'));
  it('puts the unread count on Notifications', () => {
    expect(menuFor({ role: 'USER' }, 7)[0].items.find((i) => i.label === 'Notifications')?.badge).toBe(7);
  });
  it('every item has a unique href', () => {
    const hrefs = menuFor({ role: 'SUPERADMIN' }, 0).flatMap((g) => g.items.map((i) => i.href));
    // "Platform coupons" intentionally reuses the creator coupons page
    expect(new Set(hrefs).size).toBe(hrefs.length - 1);
  });
});

describe('isMenuItemActive', () => {
  const item = (label: string) => menuFor({ role: 'SUPERADMIN' }, 0).flatMap((g) => g.items).find((i) => i.label === label)!;
  it('tabbed items compare the ?tab= value, with a default tab', () => {
    expect(isMenuItemActive(item('Creator Studio'), '/creator/dashboard', null)).toBe(true);
    expect(isMenuItemActive(item('Sales'), '/creator/dashboard', null)).toBe(false);
    expect(isMenuItemActive(item('Sales'), '/creator/dashboard', 'sales')).toBe(true);
    expect(isMenuItemActive(item('Users'), '/admin', 'users')).toBe(true);
    expect(isMenuItemActive(item('Overview'), '/admin', null)).toBe(true);
  });
  it('plain items match their path and sub-paths; "exact" items only the path', () => {
    expect(isMenuItemActive(item('Dashboard'), '/dashboard', null)).toBe(true);
    expect(isMenuItemActive(item('Dashboard'), '/dashboard/x', null)).toBe(false);
    expect(isMenuItemActive(item('New course'), '/creator/courses/new', null)).toBe(true);
  });
});

describe('isDashboardPath', () => {
  it.each(['/dashboard', '/admin', '/superadmin', '/creator/dashboard', '/creator/courses/new', '/my-courses', '/profile', '/notifications'])('%s is inside the shell', (p) => expect(isDashboardPath(p)).toBe(true));
  it.each(['/', '/courses', '/courses/x', '/login', '/learn/e1', '/preview/c1', '/cart', '/administrator'])('%s is a public page', (p) => expect(isDashboardPath(p)).toBe(false));
});
