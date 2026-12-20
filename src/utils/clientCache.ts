// Caching intentionally disabled: all YTIntel requests load live data directly from YouTube servers.
const STORAGE_PREFIX = "ytintel_cache_";
const INDEX_KEY = "ytintel_cache_index";

// Proactively purge any legacy cached entries left in localStorage from earlier versions.
try {
  if (typeof window !== "undefined" && window.localStorage) {
    const raw = localStorage.getItem(INDEX_KEY);
    if (raw) {
      const keys = JSON.parse(raw);
      if (Array.isArray(keys)) {
        keys.forEach((k) => localStorage.removeItem(STORAGE_PREFIX + k));
      }
      localStorage.removeItem(INDEX_KEY);
    }
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        localStorage.removeItem(key);
      }
    }
  }
} catch {
  // Ignore storage errors (private mode / restricted environments)
}

export function getClientCache<T = any>(_rawKey: string): { data: T; savedAt: number } | null {
  return null;
}

export function setClientCache<T = any>(_rawKey: string, _data: T, _ttlMs?: number): void {
  // No-op: always fetch fresh data directly from server
}

export function clearClientCache(): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && key.startsWith(STORAGE_PREFIX)) {
          localStorage.removeItem(key);
        }
      }
      localStorage.removeItem(INDEX_KEY);
    }
  } catch {
    // ignore
  }
}

export function formatCacheAge(_savedAt: number): string {
  return "Live";
}
