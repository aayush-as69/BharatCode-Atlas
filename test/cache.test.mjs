import test from 'node:test';
import assert from 'node:assert/strict';
import { createCache, createMemoryCacheStore, createRedisRestCacheStore, cacheStoreFromEnv } from '../lib/cache.js';

test('cache keys are namespaced and versioned', async () => {
  const store = createMemoryCacheStore();
  const v1 = createCache({ namespace: 'github', version: 1, store });
  const v2 = createCache({ namespace: 'github', version: 2, store });
  await v1.write('repo:full', 'one');
  assert.equal(v1.key('repo:full'), 'github:v1:repo:full');
  assert.equal(await v2.read('repo:full'), null);
  assert.equal((await v1.read('repo:full')).value, 'one');
});

test('delete removes an entry and clear empties the store', async () => {
  const cache = createCache({ namespace: 'n', version: 1, store: createMemoryCacheStore() });
  await cache.write('a', 1);
  await cache.remove('a');
  assert.equal(await cache.read('a'), null);
  await cache.write('b', 2);
  await cache.clear();
  assert.equal(await cache.read('b'), null);
});

test('an expired entry is readable for the stale window but not fresh', async () => {
  const cache = createCache({ namespace: 's', version: 1, store: createMemoryCacheStore(), staleTtlMs: 5_000 });
  await cache.write('k', 'value', 0);
  const read = await cache.read('k');
  assert.equal(read.value, 'value');
  assert.equal(read.fresh, false);
});

test('memory store stays bounded', async () => {
  const store = createMemoryCacheStore({ maxEntries: 3 });
  for (let i = 0; i < 10; i++) await store.set('k' + i, { value: i, storedAt: Date.now(), ttlMs: 60_000 }, 60_000);
  assert.ok(store.size() <= 3);
});

test('redis cache store round-trips a namespaced key', async () => {
  const calls = [];
  let stored = null;
  const fetchImpl = async (url, init) => {
    const args = JSON.parse(init.body);
    calls.push(args);
    if (args[0] === 'SET') { stored = args[2]; return new Response(JSON.stringify({ result: 'OK' }), { status: 200 }); }
    return new Response(JSON.stringify({ result: stored }), { status: 200 });
  };
  const store = createRedisRestCacheStore({ url: 'https://redis.test', token: 't', fetchImpl, prefix: 'atlas:cache' });
  await store.set('github:v1:x', { value: 1, storedAt: 1, ttlMs: 2 }, 1_000);
  assert.equal(calls[0][0], 'SET');
  assert.equal(calls[0][1], 'atlas:cache:github:v1:x');
  assert.deepEqual(await store.get('github:v1:x'), { value: 1, storedAt: 1, ttlMs: 2 });
});

test('cacheStoreFromEnv only selects redis when both URL and token exist', () => {
  assert.equal(cacheStoreFromEnv({}).kind, 'memory');
  assert.equal(cacheStoreFromEnv({ CACHE_REDIS_URL: 'https://r' }).kind, 'memory');
  assert.equal(cacheStoreFromEnv({ CACHE_REDIS_URL: 'https://r', CACHE_REDIS_TOKEN: 't' }).kind, 'redis');
});
