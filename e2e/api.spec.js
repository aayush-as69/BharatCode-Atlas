import { test, expect } from '@playwright/test';

// Each request uses a distinct forwarded client so tests never consume each
// other's quota when they share one long-lived server.
let counter = 0;
const clientIp = () => ({ 'x-forwarded-for': `10.${(Date.now() % 200) + 1}.0.${(counter++ % 250) + 1}` });
const json = (body, headers = {}) => ({ headers: { 'content-type': 'application/json', ...clientIp(), ...headers }, data: body });

test('research rejects invalid JSON with 400', async ({ request }) => {
  const response = await request.post('/api/research', {
    headers: { 'content-type': 'application/json', ...clientIp() },
    data: Buffer.from('{oops', 'utf8')
  });
  expect(response.status()).toBe(400);
  expect((await response.json()).error).toMatch(/JSON/);
});

test('research rejects an oversized body with 413', async ({ request }) => {
  const response = await request.post('/api/research', json({ question: 'x'.repeat(20_000) }));
  expect(response.status()).toBe(413);
});

test('research rejects missing fields with 400', async ({ request }) => {
  const response = await request.post('/api/research', json({}));
  expect(response.status()).toBe(400);
  expect((await response.json()).error).toMatch(/required/i);
});

test('research rate limits a client with 429 and Retry-After', async ({ request }, testInfo) => {
  const host = testInfo.project.name === 'mobile-chrome' ? '192.0.2.77' : '192.0.2.78';
  const headers = { 'content-type': 'application/json', 'x-forwarded-for': host };
  let last;
  for (let i = 0; i < 6; i++) last = await request.post('/api/research', { headers, data: { question: 'security' } });
  expect(last.status()).toBe(429);
  expect(Number(last.headers()['retry-after'])).toBeGreaterThanOrEqual(1);
});

test('for-you rejects an invalid GitHub username before any upstream call', async ({ request }) => {
  const response = await request.post('/api/for-you', json({ github: 'not a user!!' }));
  expect(response.status()).toBe(400);
  expect((await response.json()).error).toMatch(/GitHub username/i);
});

test('for-you requires a JSON content type', async ({ request }) => {
  const response = await request.post('/api/for-you', { headers: { 'content-type': 'text/plain', ...clientIp() }, data: '{}' });
  expect(response.status()).toBe(415);
});
