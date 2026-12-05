import { API_URL } from './api-url';
import { getRefreshToken, saveSession } from './token-storage';

// One refresh at a time: if several requests 401 together they all await the same in-flight refresh
// (rotation invalidates the old token, so parallel refreshes would log the user out).
// The promise is dropped the moment it settles; a request that 401s *after* that point notices the token already changed
// (see base-api.ts) and just retries, instead of depending on a timer to forget a stale, already-resolved promise.
let refreshing: Promise<boolean> | null = null;

async function doRefresh(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const data = await res.json();
    saveSession(data.accessToken, data.refreshToken, data.user);
    return true;
  } catch {
    return false;
  }
}

export function refreshSession(): Promise<boolean> {
  if (!refreshing) refreshing = doRefresh().finally(() => { refreshing = null; });
  return refreshing;
}
