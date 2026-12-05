/** Routes rendered inside the signed-in dashboard shell (sidebar + content). They show the global header but no footer. */
export const DASHBOARD_PREFIXES = ['/dashboard', '/my-courses', '/recommendations', '/purchases', '/profile', '/notifications', '/creator', '/admin', '/superadmin'];

export const isDashboardPath = (pathname: string): boolean => DASHBOARD_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + '/'));
