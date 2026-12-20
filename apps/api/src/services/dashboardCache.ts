import type { DashboardResponse } from '@nemo/shared';

interface CacheEntry {
  data: DashboardResponse;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 30_000;
const cache = new Map<string, CacheEntry>();

export function dashboardCacheKey(userId: string, month?: string): string {
  return `${userId}::${month ?? 'current'}`;
}

export function getCachedDashboard(
  userId: string,
  month?: string,
): DashboardResponse | null {
  const key = dashboardCacheKey(userId, month);
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

export function setCachedDashboard(
  userId: string,
  month: string | undefined,
  data: DashboardResponse,
  ttlMs = DEFAULT_TTL_MS,
): void {
  const key = dashboardCacheKey(userId, month);
  cache.set(key, {
    data,
    expiresAt: Date.now() + ttlMs,
  });
}

export function invalidateUserDashboardCache(userId: string): void {
  const prefix = `${userId}::`;
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) {
      cache.delete(key);
    }
  }
}
