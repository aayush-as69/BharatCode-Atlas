import OpenAI from 'openai';
import { createBharatCodeProvider, DEFAULT_MODEL } from './ai-provider.js';

const REQUEST_TIMEOUT_MS = 30_000;

export function getBharatCodeClient(env = process.env) {
  const apiKey = env.BHARATCODE_API_KEY;
  if (!apiKey) return null;
  return new OpenAI({
    apiKey,
    baseURL: env.BHARATCODE_BASE_URL || 'https://bharatcode.ai/api/model/v1',
    timeout: REQUEST_TIMEOUT_MS,
    maxRetries: 1
  });
}

// Injectable for deterministic tests: pass `client` or `env` to avoid live calls.
export function createProviderFromEnv(env = process.env, { client } = {}) {
  return createBharatCodeProvider({
    client: client === undefined ? getBharatCodeClient(env) : client,
    model: env.BHARATCODE_MODEL || DEFAULT_MODEL
  });
}

// Never throws: upstream failures become {ok:false,error} with a safe message.
export async function askBharatCode(input, instructions) {
  return createProviderFromEnv().complete({ input, instructions });
}
