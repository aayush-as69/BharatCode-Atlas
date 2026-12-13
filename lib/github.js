import { redactSecrets, isSensitivePath } from './redact.js';
import { createCache, cacheStoreFromEnv } from './cache.js';
import {
  parseDependencies, detectAll, selectManifests, selectPriorityFiles, isPreviewable,
  fileRole, buildFingerprint, buildHypothesis
} from './repo-heuristics.js';

const API = 'https://api.github.com';
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_SOURCE_PREVIEW = 3_500;
const MAX_TREE_PATHS = 2_000;
const SUCCESS_TTL_MS = 60 * 60 * 1000;
const FAILURE_TTL_MS = 5 * 60 * 1000;
const STALE_TTL_MS = 6 * 60 * 60 * 1000;
const GITHUB_CACHE_VERSION = 2;
const MAX_RETRIES = 1;
const RETRY_BASE_MS = 200;
const MAX_CONCURRENT_GITHUB_CALLS = 4;
let activeGithubCalls = 0;
const githubWaiters = [];

// A slot is handed directly to the next waiter, so the count can never exceed
// the limit even if a fresh caller arrives between a release and a wake-up.
async function withGithubSlot(operation) {
  if (activeGithubCalls < MAX_CONCURRENT_GITHUB_CALLS) {
    activeGithubCalls++;
  } else {
    await new Promise((resolve) => githubWaiters.push(resolve));
  }
  try { return await operation(); }
  finally {
    const next = githubWaiters.shift();
    if (next) next(); else activeGithubCalls--;
  }
}
const RATE_LIMIT_COOLDOWN_MS = 5 * 60 * 1000;
let rateLimitedUntil = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const jitter = (ms) => Math.round(ms * (0.5 + Math.random()));

export function parseRepoUrl(url = '') {
  const m = String(url).match(/github\.com\/([^/]+)\/([^/#?]+)/i);
  if (!m) return { owner: null, repo: null };
  const owner = m[1];
  const repo = m[2].replace(/\.git$/i, '');
  const valid = (x) => /^[A-Za-z0-9._-]{1,100}$/.test(x) && x !== '.' && x !== '..';
  return valid(owner) && valid(repo) ? { owner, repo } : { owner: null, repo: null };
}

export const isBlockedSourcePath = isSensitivePath;

export class GitHubError extends Error {
  constructor(status, rateLimited = false) {
    super('GitHub API ' + status);
    this.name = 'GitHubError';
    this.status = status;
    this.rateLimited = rateLimited;
  }
}

function noteQuotaHeaders(res) {
  const remaining = res.headers.get('x-ratelimit-remaining');
  if (remaining !== '0') return;
  const reset = Number(res.headers.get('x-ratelimit-reset'));
  const until = Number.isFinite(reset) && reset > 0 ? reset * 1000 : Date.now() + RATE_LIMIT_COOLDOWN_MS;
  rateLimitedUntil = Math.max(rateLimitedUntil, Math.min(until, Date.now() + 60 * 60 * 1000));
}

async function github(path, attempt = 0) {
  if (Date.now() < rateLimitedUntil) throw new GitHubError(429, true);
  const token = process.env.GITHUB_TOKEN;
  let res;
  try {
    res = await withGithubSlot(() => fetch(API + path, {
      headers: { accept: 'application/vnd.github+json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      next: { revalidate: 3600 }
    }));
  } catch (error) {
    // Retry transient network/timeout failures once with jittered backoff.
    if (attempt < MAX_RETRIES) {
      await sleep(jitter(RETRY_BASE_MS * (attempt + 1)));
      return github(path, attempt + 1);
    }
    throw new GitHubError(error?.name === 'TimeoutError' ? 'timeout' : 'network');
  }
  if (!res.ok) {
    const rateLimited = res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0');
    if (rateLimited) rateLimitedUntil = Date.now() + RATE_LIMIT_COOLDOWN_MS;
    // Retry only server-side failures, never auth/not-found/quota responses.
    if (res.status >= 500 && attempt < MAX_RETRIES) {
      await sleep(jitter(RETRY_BASE_MS * (attempt + 1)));
      return github(path, attempt + 1);
    }
    throw new GitHubError(res.status, rateLimited);
  }
  noteQuotaHeaders(res);
  return res.json();
}

const decode = (response) => (response?.content ? Buffer.from(response.content, 'base64').toString('utf8') : '');
const contentsPath = (owner, repo, filePath) =>
  '/repos/' + owner + '/' + repo + '/contents/' + filePath.split('/').map(encodeURIComponent).join('/');

function describeError(error) {
  if (error?.rateLimited) return 'GitHub rate limit reached. Set GITHUB_TOKEN to raise it, or try again later.';
  if (error?.status === 404) return 'Repository not found or not public.';
  if (error?.status === 'timeout') return 'GitHub did not respond in time.';
  return 'Repository inspection is unavailable right now.';
}

// Versioned, namespaced cache. Light and full inspections use distinct keys so
// a light result can never satisfy a full-inspection request.
const inspectionCache = createCache({
  namespace: 'github',
  version: GITHUB_CACHE_VERSION,
  store: cacheStoreFromEnv(),
  defaultTtlMs: SUCCESS_TTL_MS,
  staleTtlMs: STALE_TTL_MS
});
const inflight = new Map();
const cacheLabel = () => (inspectionCache.distributed ? 'shared' : 'memory');

// Test helper: forget cached and in-flight inspections and the quota cooldown.
// The in-memory store clears synchronously, so callers may use this as a reset.
export function clearInspectionCache() {
  inspectionCache.clear();
  inflight.clear();
  rateLimitedUntil = 0;
}

export function getInspectionCacheInfo() {
  return { distributed: inspectionCache.distributed, version: GITHUB_CACHE_VERSION, staleTtlMs: STALE_TTL_MS };
}

// Never throws. Returns {ok:true,...} or {ok:false,error}. Failures are cached
// briefly so a page that fans out cannot hammer GitHub while it is rate limiting.
// options.light skips file-content fetches (README + manifests are still read).
export async function inspectRepository(githubRepo, { light = false } = {}) {
  const key = String(githubRepo || '').toLowerCase() + ':' + (light ? 'light' : 'full');
  let hit = null;
  try { hit = await inspectionCache.read(key); } catch { hit = null; }
  if (hit?.fresh) return { ...hit.value, cache: cacheLabel() };
  // During an upstream quota cooldown, serve previously successful evidence
  // rather than fan out another wave of API requests.
  if (Date.now() < rateLimitedUntil && hit?.value?.ok) return { ...hit.value, cache: 'stale', stale: true, ageMs: hit.ageMs };
  if (inflight.has(key)) return inflight.get(key);

  const promise = run(githubRepo, light)
    .then(async (data) => {
      // Serve stale evidence if a refresh fails and a previous success exists.
      if (!data.ok && hit?.value?.ok) return { ...hit.value, cache: 'stale', stale: true, ageMs: hit.ageMs };
      try { await inspectionCache.write(key, data, data.ok ? SUCCESS_TTL_MS : FAILURE_TTL_MS); } catch { /* cache write is best-effort */ }
      return data;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

async function run(githubRepo, light) {
  const { owner, repo } = parseRepoUrl(githubRepo);
  if (!owner || !repo) return { ok: false, error: 'Invalid GitHub repository URL' };

  try {
    const meta = await github('/repos/' + owner + '/' + repo);
    const tree = await github('/repos/' + owner + '/' + repo + '/git/trees/' + encodeURIComponent(meta.default_branch) + '?recursive=1');
    const blobs = (tree.tree || []).filter((x) => x.type === 'blob');
    const paths = blobs.map((x) => x.path).slice(0, MAX_TREE_PATHS);
    const sizes = new Map(blobs.map((x) => [x.path, x.size]));

    let readme = '';
    const readmePath = paths.find((p) => /^readme(\.(md|markdown|rst|txt))?$/i.test(p));
    if (readmePath) {
      try { readme = decode(await github(contentsPath(owner, repo, readmePath))).slice(0, 20_000); } catch { /* optional */ }
    }

    // Dependencies come from the FULL manifest, not from a truncated preview.
    const manifests = selectManifests(paths.filter((p) => !isBlockedSourcePath(p)), light ? 4 : 8);
    const deps = new Set();
    const manifestContent = new Map();
    await Promise.all(manifests.map(async (path) => {
      try {
        const text = decode(await github(contentsPath(owner, repo, path)));
        manifestContent.set(path, text);
        for (const name of parseDependencies(path, text)) deps.add(name);
      } catch { /* a missing manifest only lowers confidence */ }
    }));

    const detected = detectAll({ paths, readme, deps });

    const listed = selectPriorityFiles(paths, isBlockedSourcePath);
    const sourceFiles = await mapLimit(listed, 3, async (path) => {
      let preview = null;
      if (!light && isPreviewable(path)) {
        try {
          const text = manifestContent.get(path) ?? decode(await github(contentsPath(owner, repo, path)));
          preview = redactSecrets(text).slice(0, MAX_SOURCE_PREVIEW);
        } catch { /* listed without preview */ }
      }
      return { path, size: sizes.get(path) ?? null, role: fileRole(path), preview };
    });

    const dependencySignals = [];
    for (const [name, hits] of Object.entries(detected.technologies.evidence)) {
      for (const hit of hits) {
        if (hit.startsWith('dependency: ')) dependencySignals.push({ technology: name, dependency: hit.slice(12) });
      }
    }

    return {
      ok: true,
      inspected_at: new Date().toISOString(),
      repository: {
        full_name: meta.full_name, description: meta.description, stars: meta.stargazers_count, forks: meta.forks_count,
        open_issues: meta.open_issues_count, default_branch: meta.default_branch, language: meta.language,
        updated_at: meta.updated_at, license: meta.license?.spdx_id || null
      },
      files: { count: paths.length, truncated: Boolean(tree.truncated) || blobs.length > MAX_TREE_PATHS, readme_found: Boolean(readme), manifests },
      technologies: detected.technologies.names,
      architecture: detected.architecture.names,
      evidence: {
        technology_detection: 'Dependency manifests, repository file paths, and README terms',
        sample_files: paths.slice(0, 60),
        technologies: detected.technologies.evidence,
        architecture: detected.architecture.evidence,
        architecture_hypothesis: buildHypothesis(detected.architecture.evidence),
        source_files: sourceFiles,
        architecture_fingerprint: buildFingerprint(sourceFiles, detected.architecture.evidence),
        dependency_signals: dependencySignals
      }
    };
  } catch (error) {
    return { ok: false, error: describeError(error), rateLimited: Boolean(error?.rateLimited) };
  }
}

// Resolves with the promise's value, or with `fallback` after `ms`. Used to keep
// a page render bounded even when many upstream inspections are slow.
export function withDeadline(promise, ms, fallback) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(typeof fallback === 'function' ? fallback() : fallback), Math.max(1, ms));
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Runs `worker` over `items` with bounded concurrency, preserving order.
export async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await worker(items[i], i);
    }
  }));
  return results;
}
