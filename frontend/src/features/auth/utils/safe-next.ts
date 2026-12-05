/** Only allow same-site relative redirects after login (blocks `//evil.com` and absolute URLs). */
export function safeNext(next: string | null | undefined): string | null {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : null;
}
