type CacheEntry = { expires: number; value: unknown };
const store = new Map<string, CacheEntry>();
const MAX_ENTRIES = 200;

export function cacheGet<T>(key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (entry.expires < Date.now()) {
    store.delete(key);
    return null;
  }
  return entry.value as T;
}

export function cacheSet(key: string, value: unknown, ttlMs = 8_000): void {
  if (store.size >= MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest) store.delete(oldest);
  }
  store.set(key, { expires: Date.now() + ttlMs, value });
}

export function bustUserCache(uid: string): void {
  const prefix = `u:${uid}:`;
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}
