/**
 * Always an absolute URL pointing at Kong (the API gateway) — set by docker-compose.yml to http://localhost:8000.
 * frontend-nginx (serving this app, port 80) and Kong (port 8000) are separate origins; Kong's CORS config allows the
 * frontend's origins. Falls back to the backend's own port only if the variable is entirely unset.
 * Endpoint paths already carry their `/api/...` prefix, so NEXT_PUBLIC_API_URL is the gateway ORIGIN only.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

/** For links the browser must navigate to directly (not fetch), like starting the Google OAuth redirect flow. */
export function apiUrl(path: string): string {
  return `${API_URL}${path}`;
}

/** Resolve a stored asset URL (e.g. "/api/files/<id>?t=…") to something an <img>/<video> can load. Absolute URLs pass through. */
export function assetUrl(url?: string | null): string | null {
  if (!url) return null;
  if (/^https?:\/\//i.test(url) || url.startsWith('data:') || url.startsWith('blob:')) return url;
  return `${API_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}
