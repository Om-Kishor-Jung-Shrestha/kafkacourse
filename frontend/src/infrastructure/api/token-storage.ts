/**
 * Browser persistence of the session (access token, refresh token, user snapshot) plus a tiny event so every tab/component
 * can react to login / logout. This is transport-level plumbing that base-api needs; the auth FEATURE builds on it.
 */
const AUTH_EVENT = 'multihub:auth';
const ACCESS = 'accessToken';
const REFRESH = 'refreshToken';
const USER = 'user';

const hasWindow = () => typeof window !== 'undefined';

function emitAuthChange() {
  if (hasWindow()) window.dispatchEvent(new Event(AUTH_EVENT));
}

export function onAuthChange(cb: () => void): () => void {
  window.addEventListener(AUTH_EVENT, cb);
  window.addEventListener('storage', cb); // other tabs
  return () => {
    window.removeEventListener(AUTH_EVENT, cb);
    window.removeEventListener('storage', cb);
  };
}

export const getAccessToken = (): string | null => (hasWindow() ? localStorage.getItem(ACCESS) : null);
export const getRefreshToken = (): string | null => (hasWindow() ? localStorage.getItem(REFRESH) : null);

export function saveSession(accessToken: string, refreshToken: string, user: unknown) {
  localStorage.setItem(ACCESS, accessToken);
  localStorage.setItem(REFRESH, refreshToken);
  localStorage.setItem(USER, JSON.stringify(user));
  emitAuthChange();
}

export function updateStoredUser(user: unknown) {
  localStorage.setItem(USER, JSON.stringify(user));
  emitAuthChange();
}

export function clearSession() {
  localStorage.removeItem(ACCESS);
  localStorage.removeItem(REFRESH);
  localStorage.removeItem(USER);
  emitAuthChange();
}

export function getStoredUser<T = unknown>(): T | null {
  if (!hasWindow()) return null;
  try {
    const raw = localStorage.getItem(USER);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
