export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  /** Seconds until the current window resets (use for `Retry-After`). */
  retryAfterSec: number;
}

/**
 * Fixed-window counter, in process memory. Deliberately dependency-free and clock-injectable so it is trivially unit-testable.
 * Scope: ONE backend process. Behind several replicas each keeps its own counters (effective limit = limit × replicas) — acceptable
 * for brute-force damping; swap this class for a Redis-backed one if you need an exact cluster-wide limit (same `hit()` contract).
 */
export class MemoryRateLimitStore {
  private windows = new Map<string, { count: number; resetAt: number }>();

  constructor(private now: () => number = Date.now, private maxKeys = 50_000) {}

  hit(key: string, limit: number, windowMs: number): RateLimitDecision {
    const t = this.now();
    let w = this.windows.get(key);
    if (!w || w.resetAt <= t) {
      if (this.windows.size >= this.maxKeys) this.purge(t);
      w = { count: 0, resetAt: t + windowMs };
      this.windows.set(key, w);
    }
    w.count += 1;
    const retryAfterSec = Math.max(1, Math.ceil((w.resetAt - t) / 1000));
    return { allowed: w.count <= limit, limit, remaining: Math.max(0, limit - w.count), retryAfterSec };
  }

  /** Drops expired windows; if the map is STILL full (an attack with unique keys), evicts the oldest so memory stays bounded. */
  private purge(t: number) {
    for (const [k, w] of this.windows) if (w.resetAt <= t) this.windows.delete(k);
    while (this.windows.size >= this.maxKeys) this.windows.delete(this.windows.keys().next().value as string);
  }

  reset() { this.windows.clear(); }
  get size() { return this.windows.size; }
}

/** Process-wide store shared by every guarded route. */
export const defaultRateLimitStore = new MemoryRateLimitStore();
