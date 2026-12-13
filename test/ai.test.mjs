import test from 'node:test';
import assert from 'node:assert/strict';
import { createBharatCodeProvider, extractText } from '../lib/ai-provider.js';

const silent = { error() {} };
const provider = (client) => createBharatCodeProvider({ client, model: 'test-model', logger: silent });
const withStatus = (status, message = 'raw upstream detail') => {
  const error = new Error(message);
  error.status = status;
  return error;
};

test('successful Responses API call returns trimmed text', async () => {
  const p = provider({ responses: { create: async () => ({ output_text: '  hello  ' }) } });
  assert.deepEqual(await p.complete({ input: 'q' }), { ok: true, text: 'hello' });
});

test('unsupported Responses endpoint falls back to Chat Completions', async () => {
  let chatCalled = false;
  const p = provider({
    responses: { create: async () => { throw withStatus(404); } },
    chat: { completions: { create: async () => { chatCalled = true; return { choices: [{ message: { content: 'fallback answer' } }] }; } } }
  });
  assert.deepEqual(await p.complete({ input: 'q', instructions: 'sys' }), { ok: true, text: 'fallback answer' });
  assert.equal(chatCalled, true);
});

test('invalid API key returns a safe auth message and does not fall back', async () => {
  let chatCalled = false;
  const p = provider({
    responses: { create: async () => { throw withStatus(401, 'sk-secret-key rejected'); } },
    chat: { completions: { create: async () => { chatCalled = true; return {}; } } }
  });
  const result = await p.complete({ input: 'q' });
  assert.equal(result.ok, false);
  assert.match(result.error, /credentials/i);
  assert.ok(!result.error.includes('sk-secret-key'));
  assert.equal(chatCalled, false);
});

test('model unavailable is reported without leaking the raw message', async () => {
  const p = provider({ responses: { create: async () => { throw withStatus(503, 'internal stack trace'); } } });
  const result = await p.complete({ input: 'q' });
  assert.equal(result.ok, false);
  assert.ok(!result.error.includes('stack trace'));
});

test('provider timeout maps to the unavailable message', async () => {
  const p = provider({ responses: { create: async () => { const e = new Error('timeout'); e.name = 'TimeoutError'; throw e; } } });
  const result = await p.complete({ input: 'q' });
  assert.equal(result.ok, false);
  assert.match(result.error, /unavailable/i);
});

test('rate limiting maps to a clear message', async () => {
  const p = provider({ responses: { create: async () => { throw withStatus(429); } } });
  const result = await p.complete({ input: 'q' });
  assert.equal(result.ok, false);
  assert.match(result.error, /rate limiting/i);
});

test('empty output is rejected', async () => {
  const p = provider({ responses: { create: async () => ({ output_text: '   ' }) } });
  assert.deepEqual(await p.complete({ input: 'q' }), { ok: false, error: 'The AI model returned an empty answer.' });
});

test('unexpected response shape is treated as empty', async () => {
  const p = provider({ responses: { create: async () => ({ unexpected: true }) } });
  assert.equal((await p.complete({ input: 'q' })).ok, false);
});

test('network failure never throws and hides the raw error', async () => {
  const p = provider({ responses: { create: async () => { throw new Error('ECONNRESET at 10.0.0.1'); } } });
  const result = await p.complete({ input: 'q' });
  assert.equal(result.ok, false);
  assert.ok(!result.error.includes('10.0.0.1'));
});

test('a missing client is reported as not configured', async () => {
  assert.deepEqual(await provider(null).complete({ input: 'q' }), { ok: false, error: 'The AI model is not configured on this deployment.' });
});

test('extractText understands the Responses output array shape', () => {
  assert.equal(extractText({ output: [{ content: [{ text: 'a' }, { text: 'b' }] }] }), 'ab');
  assert.equal(extractText(null), '');
  assert.equal(extractText({}), '');
});
