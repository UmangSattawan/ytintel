// Client-side persistent cache (memory + localStorage) to prevent repeated API calls for the same link

const STORAGE_PREFIX = "ytintel_cache_v2_";
const INDEX_KEY = "ytintel_cache_index_v2";
const MAX_LOCAL_ENTRIES = 24;
export const DEFAULT_CLIENT_TTL_MS = 30 * 60 * 1000; // 30 minutes

interface StoredCacheItem<T = any> {
  data: T;
  savedAt: number;
  expiresAt: number;
}

const memoryStore = new Map<string, StoredCacheItem>();

function normalizeKey(key: string): string {
  return key.trim().toLowerCase();
}

function readIndex(): string[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeIndex(keys: string[]) {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(keys));
  } catch {
    // Ignore quota errors
  }
}

export function getClientCache<T = any>(rawKey: string): { data: T; savedAt: number } | null {
  const key = normalizeKey(rawKey);
  const now = Date.now();

  const mem = memoryStore.get(key);
  if (mem) {
    if (mem.expiresAt > now) {
      return { data: mem.data as T, savedAt: mem.savedAt };
    }
    memoryStore.delete(key);
  }

  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed: StoredCacheItem<T> = JSON.parse(raw);
    if (parsed && parsed.expiresAt > now) {
      memoryStore.set(key, parsed);
      return { data: parsed.data, savedAt: parsed.savedAt };
    }
    localStorage.removeItem(STORAGE_PREFIX + key);
  } catch {
    // Ignore parse errors
  }
  return null;
}

export function setClientCache<T = any>(rawKey: string, data: T, ttlMs: number = DEFAULT_CLIENT_TTL_MS): void {
  const key = normalizeKey(rawKey);
  const now = Date.now();
  const entry: StoredCacheItem<T> = {
    data,
    savedAt: now,
    expiresAt: now + ttlMs
  };
  memoryStore.set(key, entry);

  try {
    const serialized = JSON.stringify(entry);
    // Avoid bloating localStorage with oversized payloads (> 450KB)
    if (serialized.length > 450_000) return;

    const index = readIndex().filter((k) => k !== key);
    index.push(key);
    while (index.length > MAX_LOCAL_ENTRIES) {
      const oldest = index.shift();
      if (oldest) localStorage.removeItem(STORAGE_PREFIX + oldest);
    }
    localStorage.setItem(STORAGE_PREFIX + key, serialized);
    writeIndex(index);
  } catch {
    // Clear oldest local cache entries on storage quota error
    try {
      const index = readIndex();
      for (let i = 0; i < Math.min(5, index.length); i++) {
        const oldest = index.shift();
        if (oldest) localStorage.removeItem(STORAGE_PREFIX + oldest);
      }
      writeIndex(index);
    } catch {
      // Ignore
    }
  }
}

export function clearClientCache(): void {
  memoryStore.clear();
  try {
    const index = readIndex();
    index.forEach((k) => localStorage.removeItem(STORAGE_PREFIX + k));
    localStorage.removeItem(INDEX_KEY);
  } catch {
    // Ignore
  }
}

export function formatCacheAge(savedAt?: number | string): string {
  if (!savedAt) return "";
  const ms = typeof savedAt === "string" ? new Date(savedAt).getTime() : savedAt;
  if (Number.isNaN(ms)) return "";
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin === 1) return "1m ago";
  return `${diffMin}m ago`;
}
