import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryRateStore, createRedisRestStore, createRateLimitStoreFromEnv, resolveRateLimitPolicy } from '../lib/rate-limit-store.js';
import { createAsyncRateLimiter, createRateLimiter } from '../lib/rate-limit.js';

test('two instances sharing a store enforce one global count', async () => {
  const store = createMemoryRateStore();
  const a = createAsyncRateLimiter({ store, windowMs: 60_000, max: 2, namespace: 'shared' });
  const b = createAsyncRateLimiter({ store, windowMs: 60_000, max: 2, namespace: 'shared' });
  assert.equal((await a.check('ip', { now: 1_000 })).allowed, true);
  assert.equal((await b.check('ip', { now: 1_001 })).allowed, true);
  const blocked = await b.check('ip', { now: 1_002 });
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfter >= 1);
});

test('concurrent requests across instances never exceed the threshold', async () => {
  const store = createMemoryRateStore();
  const limiters = Array.from({ length: 5 }, () => createAsyncRateLimiter({ store, windowMs: 60_000, max: 3, namespace: 'global' }));
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => limiters[i % 5].check('global', { now: 5_000 })));
  assert.equal(results.filter((r) => r.allowed).length, 3);
});

test('an expired window allows the key again', async () => {
  const store = createMemoryRateStore();
  const limiter = createAsyncRateLimiter({ store, windowMs: 1_000, max: 1, namespace: 'expiry' });
  assert.equal((await limiter.check('k', { now: 0 })).allowed, true);
  assert.equal((await limiter.check('k', { now: 500 })).allowed, false);
  assert.equal((await limiter.check('k', { now: 1_001 })).allowed, true);
});

test('store outage fails closed for expensive limits', async () => {
  const store = { kind: 'redis', distributed: true, increment: async () => { throw new Error('down'); } };
  const limiter = createAsyncRateLimiter({ store, windowMs: 60_000, max: 10, namespace: 'outage', failClosed: true });
  const result = await limiter.check('k');
  assert.equal(result.allowed, false);
  assert.equal(result.unavailable, true);
  assert.equal(result.retryAfter, 30);
});

test('store outage falls back to the local limiter for cheap limits', async () => {
  const store = { kind: 'redis', distributed: true, increment: async () => { throw new Error('down'); } };
  const fallback = createRateLimiter({ windowMs: 60_000, max: 1 });
  const limiter = createAsyncRateLimiter({ store, windowMs: 60_000, max: 1, namespace: 'outage2', fallback });
  assert.equal((await limiter.check('k')).allowed, true);
  const second = await limiter.check('k');
  assert.equal(second.allowed, false);
  assert.equal(second.degraded, true);
});

test('policy requires explicit shared configuration', () => {
  assert.deepEqual(resolveRateLimitPolicy({}), { url: '', token: '', required: false, configured: false });
  assert.equal(resolveRateLimitPolicy({ RATE_LIMIT_REQUIRE_SHARED: 'true' }).required, true);
  assert.equal(createRateLimitStoreFromEnv({}).distributed, false);
});

test('redis store issues an atomic EVAL increment', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ result: [2, 5_000] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const store = createRedisRestStore({ url: 'https://redis.test', token: 't', fetchImpl });
  assert.deepEqual(await store.increment('k', 60_000), { count: 2, ttlMs: 5_000 });
  assert.equal(calls[0][0], 'EVAL');
  assert.equal(store.distributed, true);
});

test('redis store surfaces a failed command so callers can degrade', async () => {
  const store = createRedisRestStore({ url: 'https://redis.test', token: 't', fetchImpl: async () => new Response('{}', { status: 503 }) });
  await assert.rejects(() => store.increment('k', 1_000));
});
