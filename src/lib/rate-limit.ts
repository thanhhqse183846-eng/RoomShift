const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const MAX_TRACKED_KEYS = 2000;

interface FailureEntry {
  count: number;
  resetAt: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const failureStore = new Map<string, FailureEntry>();

function getActiveEntry(key: string, nowMs: number): FailureEntry | null {
  const entry = failureStore.get(key);
  if (!entry) return null;
  if (nowMs >= entry.resetAt) {
    failureStore.delete(key);
    return null;
  }
  return entry;
}

function buildBlockedResult(resetAt: number, nowMs: number): RateLimitResult {
  const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - nowMs) / 1000));
  return { allowed: false, remaining: 0, retryAfterSeconds };
}

function pruneExpiredEntries(nowMs: number): void {
  for (const [k, entry] of failureStore.entries()) {
    if (nowMs >= entry.resetAt) {
      failureStore.delete(k);
    }
  }
}

/** Check whether a login key is currently allowed without recording a failure. */
export function checkLoginRateLimit(key: string, nowMs = Date.now()): RateLimitResult {
  const entry = getActiveEntry(key, nowMs);
  if (!entry) {
    return { allowed: true, remaining: MAX_ATTEMPTS, retryAfterSeconds: 0 };
  }
  if (entry.count >= MAX_ATTEMPTS) {
    return buildBlockedResult(entry.resetAt, nowMs);
  }
  return {
    allowed: true,
    remaining: MAX_ATTEMPTS - entry.count,
    retryAfterSeconds: 0,
  };
}

/** Record a failed login attempt and return the updated rate-limit status. */
export function recordLoginFailure(key: string, nowMs = Date.now()): RateLimitResult {
  const existing = getActiveEntry(key, nowMs);
  if (!existing) {
    if (failureStore.size >= MAX_TRACKED_KEYS) {
      pruneExpiredEntries(nowMs);
      if (failureStore.size >= MAX_TRACKED_KEYS) {
        const oldestKey = failureStore.keys().next().value;
        if (oldestKey !== undefined) {
          failureStore.delete(oldestKey);
        }
      }
    }
    failureStore.set(key, { count: 1, resetAt: nowMs + WINDOW_MS });
    return { allowed: true, remaining: MAX_ATTEMPTS - 1, retryAfterSeconds: 0 };
  }

  existing.count += 1;
  if (existing.count > MAX_ATTEMPTS) {
    return buildBlockedResult(existing.resetAt, nowMs);
  }
  return {
    allowed: true,
    remaining: MAX_ATTEMPTS - existing.count,
    retryAfterSeconds: 0,
  };
}

/** Clear recorded login failures for a key after successful authentication. */
export function clearLoginFailures(key: string): void {
  failureStore.delete(key);
}
