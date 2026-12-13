// BharatCode model provider.
//
// The gateway is OpenAI-compatible. Some deployments implement the Responses
// API, others only Chat Completions, so a 404/405/501 from Responses falls back
// to Chat Completions. This module never throws and never returns raw upstream
// error text, so route handlers can surface a safe message.

export const DEFAULT_MODEL = 'qwen-3.8-27b';

const FALLBACK_STATUSES = new Set([404, 405, 501]);

const SAFE_MESSAGES = {
  auth: 'The AI model rejected its credentials. Check the deployment configuration.',
  unsupported: 'The AI model endpoint is not supported by this deployment.',
  rate: 'The AI model is rate limiting this deployment. Please try again shortly.',
  unavailable: 'The AI model is unavailable right now. Showing retrieved projects only.'
};

function statusOf(error) {
  const status = Number(error?.status ?? error?.response?.status);
  return Number.isFinite(status) ? status : 0;
}

function safeMessage(error) {
  const status = statusOf(error);
  if (status === 401 || status === 403) return SAFE_MESSAGES.auth;
  if (status === 404 || status === 405 || status === 501) return SAFE_MESSAGES.unsupported;
  if (status === 429) return SAFE_MESSAGES.rate;
  return SAFE_MESSAGES.unavailable;
}

// Extracts text from either the Responses API shape or a plain string. Returns
// an empty string for malformed/unexpected shapes so callers can detect it.
export function extractText(response) {
  if (!response || typeof response !== 'object') return '';
  if (typeof response.output_text === 'string') return response.output_text;
  if (Array.isArray(response.output)) {
    return response.output
      .flatMap((item) => (Array.isArray(item?.content) ? item.content : []))
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

export function createBharatCodeProvider({ client, model = DEFAULT_MODEL, logger = console } = {}) {
  async function complete({ input, instructions } = {}) {
    if (!client) return { ok: false, error: 'The AI model is not configured on this deployment.' };
    try {
      let response;
      try {
        response = await client.responses.create({
          model,
          ...(instructions ? { instructions } : {}),
          input,
          store: false
        });
      } catch (error) {
        if (!FALLBACK_STATUSES.has(statusOf(error))) throw error;
        const fallback = await client.chat.completions.create({
          model,
          messages: [
            ...(instructions ? [{ role: 'system', content: instructions }] : []),
            { role: 'user', content: input }
          ]
        });
        response = { output_text: fallback?.choices?.[0]?.message?.content };
      }
      const text = extractText(response);
      if (!text.trim()) return { ok: false, error: 'The AI model returned an empty answer.' };
      return { ok: true, text: text.trim() };
    } catch (error) {
      logger.error('[ai] model request failed:', statusOf(error) || error?.name || 'unknown');
      return { ok: false, error: safeMessage(error) };
    }
  }

  return { complete };
}
