// Reusable cache abstraction: TTL, namespaced + versioned keys and a pluggable
// store. The in-memory adapter is per instance; the Redis REST adapter is shared
// across instances and is selected only when both a URL and a token are set.
//
// Store interface:
//   get(key) -> entry | null      (raw entry; the cache decides freshness)
//   set(key, entry, ttlMs)        (ttlMs is the storage TTL, incl. stale window)
//   delete(key) -> void
//   clear() -> void

export function createMemoryCacheStore({ maxEntries = 500 } = {}) {
  const map = new Map();
  return {
    kind: 'memory',
    async get(key) {
      const entry = map.get(key);
      if (!entry) return null;
      if (entry.storedAt + entry.storageTtlMs <= Date.now()) { map.delete(key); return null; }
      return entry;
    },
    async set(key, entry, ttlMs) {
      map.set(key, { ...entry, storageTtlMs: ttlMs });
      while (map.size > maxEntries) map.delete(map.keys().next().value);
    },
    async delete(key) { map.delete(key); },
    async clear() { map.clear(); },
    size: () => map.size
  };
}

export function createRedisRestCacheStore({ url, token, prefix = 'atlas:cache', fetchImpl = fetch, timeoutMs = 3_000 }) {
  if (!url || !token) throw new Error('Redis REST cache store requires a URL and token');
  const endpoint = String(url).replace(/\/$/, '');
  async function command(args) {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(timeoutMs)
    });
    if (!res.ok) throw new Error('Redis REST command failed with status ' + res.status);
    const payload = await res.json();
    if (payload && payload.error) throw new Error('Redis REST command failed');
    return payload?.result;
  }
  return {
    kind: 'redis',
    async get(key) {
      const raw = await command(['GET', prefix + ':' + key]);
      if (!raw) return null;
      try { return JSON.parse(raw); } catch { return null; }
    },
    async set(key, entry, ttlMs) {
      await command(['SET', prefix + ':' + key, JSON.stringify(entry), 'PX', String(Math.max(1, Math.ceil(ttlMs)))]);
    },
    async delete(key) { await command(['DEL', prefix + ':' + key]); },
    async clear() { /* shared cache is not wiped by application code */ },
    size: () => null
  };
}

export function cacheStoreFromEnv(env = process.env) {
  const url = env.CACHE_REDIS_URL || env.RATE_LIMIT_REDIS_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.CACHE_REDIS_TOKEN || env.RATE_LIMIT_REDIS_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return createRedisRestCacheStore({ url, token, prefix: env.CACHE_REDIS_PREFIX || 'atlas:cache' });
  return createMemoryCacheStore();
}

export function createCache({ namespace, version, store = createMemoryCacheStore(), defaultTtlMs = 60_000, staleTtlMs = 0 }) {
  const prefix = namespace + ':v' + version;
  const scoped = (key) => prefix + ':' + key;
  return {
    store,
    distributed: store.kind !== 'memory',
    key: scoped,
    async read(key) {
      const entry = await store.get(scoped(key));
      if (!entry) return null;
      const ageMs = Date.now() - entry.storedAt;
      return { value: entry.value, ageMs, fresh: ageMs < entry.ttlMs };
    },
    async write(key, value, ttlMs = defaultTtlMs) {
      await store.set(scoped(key), { value, storedAt: Date.now(), ttlMs }, ttlMs + staleTtlMs);
    },
    async remove(key) { await store.delete(scoped(key)); },
    async clear() { await store.clear(); }
  };
}
