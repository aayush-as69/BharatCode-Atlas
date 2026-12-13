// Pluggable counters for rate limiting.
//
// The default adapter is per-instance memory: it is safe for local development,
// tests and single-instance deployments, but it is NOT global protection. In
// production, configure a Redis REST store (Upstash-compatible) so every server
// instance increments the same counters. The adapter interface is:
//   increment(key, windowMs) -> { count, ttlMs }
//
// `resolveRateLimitPolicy` makes the deployment intent explicit: when
// RATE_LIMIT_REQUIRE_SHARED=true and no shared store is configured, expensive
// operations must be disabled rather than silently advertised as protected.

const INCREMENT_SCRIPT = [
  "local c = redis.call('INCR', KEYS[1])",
  "if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end",
  "local t = redis.call('PTTL', KEYS[1])",
  'return {c, t}'
].join(' ');

export function createMemoryRateStore({ maxKeys = 5_000 } = {}) {
  const buckets = new Map();
  return {
    kind: 'memory',
    distributed: false,
    async increment(key, windowMs, now = Date.now()) {
      const existing = buckets.get(key);
      const bucket = existing && existing.resetAt > now ? existing : { count: 0, resetAt: now + windowMs };
      bucket.count += 1;
      buckets.set(key, bucket);
      if (buckets.size > maxKeys) {
        for (const [candidate, value] of buckets) if (value.resetAt <= now) buckets.delete(candidate);
        while (buckets.size > maxKeys) buckets.delete(buckets.keys().next().value);
      }
      return { count: bucket.count, ttlMs: Math.max(0, bucket.resetAt - now) };
    },
    async reset() { buckets.clear(); },
    size: () => buckets.size
  };
}

export function createRedisRestStore({ url, token, prefix = 'atlas:rl', fetchImpl = fetch, timeoutMs = 3_000 }) {
  if (!url || !token) throw new Error('Redis REST store requires a URL and token');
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
    distributed: true,
    async increment(key, windowMs) {
      const result = await command(['EVAL', INCREMENT_SCRIPT, '1', prefix + ':' + key, String(Math.max(1, Math.ceil(windowMs)))]);
      const count = Number(Array.isArray(result) ? result[0] : result);
      const ttlMs = Number(Array.isArray(result) ? result[1] : 0);
      if (!Number.isFinite(count)) throw new Error('Redis REST returned an unexpected shape');
      return { count, ttlMs: ttlMs > 0 ? ttlMs : windowMs };
    },
    async reset() { /* shared data is intentionally not wiped by application code */ },
    size: () => null
  };
}

export function resolveRateLimitPolicy(env = process.env) {
  const url = env.RATE_LIMIT_REDIS_URL || env.UPSTASH_REDIS_REST_URL || '';
  const token = env.RATE_LIMIT_REDIS_TOKEN || env.UPSTASH_REDIS_REST_TOKEN || '';
  const required = String(env.RATE_LIMIT_REQUIRE_SHARED || '').toLowerCase() === 'true';
  return { url, token, required, configured: Boolean(url && token) };
}

export function createRateLimitStoreFromEnv(env = process.env) {
  const policy = resolveRateLimitPolicy(env);
  if (policy.configured) {
    return {
      store: createRedisRestStore({ url: policy.url, token: policy.token, prefix: env.RATE_LIMIT_PREFIX || 'atlas:rl' }),
      distributed: true,
      required: policy.required
    };
  }
  return { store: createMemoryRateStore(), distributed: false, required: policy.required };
}
