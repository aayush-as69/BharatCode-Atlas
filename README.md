<div align="center">

# BharatCode Atlas

**What should I investigate next, and what can I learn from how other teams built it?**

A project-discovery and research workspace for the BharatCode Build League.
Explore the Build League project corpus, compare how teams built their projects, and keep your own research notes.

[![CI](https://github.com/aayush-as69/BharatCode-Atlas/actions/workflows/atlas-ci.yml/badge.svg)](https://github.com/aayush-as69/BharatCode-Atlas/actions/workflows/atlas-ci.yml)
![Next.js 15](https://img.shields.io/badge/Next.js-15-black)
![React 19](https://img.shields.io/badge/React-19-149eca)
![JavaScript only](https://img.shields.io/badge/JavaScript-only-f7df1e)

[Quick start](#quick-start) · [Features](#features) · [How it works](#how-it-works) · [Configuration](#configuration) · [Security](#security-and-privacy) · [Landing page](landing/index.html)

</div>

---

## Features

| | |
|---|---|
| **Explore** | Search, filter by signal, sort, and page through the full corpus (294 projects at the last sync). Categories, rankings and hidden-gem discovery. |
| **For You** | Recommendations from your interests and, optionally, public GitHub profiles. No sign-in. |
| **Repository intelligence** | Technology and architecture signals read from dependency manifests, file paths and READMEs, with the evidence shown next to each claim. |
| **Compare** | Put 2–4 projects side by side: source metrics, architecture layers, technologies and evidence. |
| **Research workspace** | Study status, notes, questions, ideas and learning goals, saved in your browser. |
| **AI Researcher** | Ask a question and get an answer grounded in retrieved Atlas records, citing projects by rank and name. |

Atlas keeps BharatCode's published facts separate from its own derived analysis, and never presents its scores as official BharatCode classifications.

## Quick start

```bash
npm ci
npm run dev
```

Open the local Next.js server it prints. Everything works without any configuration; add the [optional variables](#configuration) to raise GitHub limits or enable AI answers.

Before sending a change:

```bash
npm run verify:js     # JavaScript-only rule
npm run verify:data   # dataset integrity
npm run lint          # ESLint (next/core-web-vitals + core JS rules)
npm test              # unit and route tests, no network needed
npm run build
npm run audit:prod    # production dependency audit
npm run test:e2e      # Playwright (build first; installs Chromium once)
```

`npm run test:e2e` starts the production server on port 3100 and runs Chromium desktop and mobile projects. Install the browser once with `npm run test:e2e:install`.

## How it works

```mermaid
flowchart TD
  A[Explore / For You] --> B[Project page]
  B --> C[Study this]
  B --> D[Compare 2–4 repos]
  C --> E[Research workspace]
  D --> E
  E --> F[To Study → Studying → Learned → Applied]
```

### Repository intelligence

Atlas does not pretend that a keyword badge is a complete code audit. The inspector reads public repository metadata, file paths, dependency manifests and README text, in that order of trust:

1. **Dependency manifests** (strongest): exact names parsed from `package.json`, `requirements.txt`, `pyproject.toml`, `go.mod` and `Cargo.toml`, only from their real dependency sections.
2. **File paths**: matched by path segment, never raw substring.
3. **README terms** (weakest): anyone can write anything in a README.

From these it produces technology signals, architecture signals, dependency evidence, an architecture hypothesis and an architecture fingerprint. It is evidence-backed heuristic analysis, not a manual code review.

### Compare

Compare shows BharatCode votes, captured GitHub stars, community score, Atlas relevance, the hidden-gem signal, architecture layers, technologies and the evidence behind each detection. The goal is to understand **how implementations differ**, not to rank which is "better".

### Research workspace

Each entry holds why you saved it, what you want to learn, architecture notes, useful technologies, ideas to adapt, questions, personal notes, a collection and a status (To Study, Studying, Learned, Applied). Entries live in your browser's `localStorage`; no account is required.

### AI Researcher

Questions are tokenized (stopwords dropped, short technical terms such as `rag`, `llm` and `ocr` kept, a few synonyms expanded) and matched against the corpus, with name matches weighted above description matches. The retrieved records are then passed to the configured model as fenced, **untrusted** data, and shown next to the answer so you can inspect them. Without a configured model you still get the retrieved projects and an explanatory message.

### Data integrity

- Descriptions are truncated at the source (about 190 characters), so description-based signals only see that text.
- Rows carry `quality_flags`: `duplicate_repo` when several entries share a repository, and `minimal_description` when the text is too short to score. Hidden gems skips minimal rows and shows each shared repository once.
- Project ids derive from the repository (`owner-repo`, with `-2`, `-3` for repeats), not from rank, so they survive re-syncs. Old `p001`-style links redirect.

Refresh the dataset with `npm run data:sync`. It parses the BharatCode project page, decodes HTML entities once, assigns ids, adds quality flags, validates the result (unique ids and ranks, numeric fields, GitHub URLs) and only then writes `data/projects.json`. `npm run verify:data` runs the same validation on the committed file.

## Configuration

Copy `.env.example` to `.env.local` (git-ignored). Every variable is optional.

| Variable | Purpose |
|---|---|
| `GITHUB_TOKEN` | Raises GitHub API limits for repository inspection, `/intelligence` and For You. Without it GitHub allows 60 requests per hour per IP and those features degrade to a clear "rate limit" message. |
| `BHARATCODE_API_KEY` | Enables AI Researcher answers. |
| `BHARATCODE_BASE_URL` | Model API base URL (default `https://bharatcode.ai/api/model/v1`). |
| `BHARATCODE_MODEL` | Model name (default `qwen-3.8-27b`). |
| `TRUSTED_IP_HEADER` | A request header that **your own proxy or CDN always sets** to the real client IP (for example `cf-connecting-ip`). Used for per-client rate limiting. |
| `TRUST_PROXY_XFF` | Set to `true` only when a trusted reverse proxy appends `x-forwarded-for`. Atlas then uses the **last** hop. Leave unset otherwise. |
| `RATE_LIMIT_REDIS_URL` / `RATE_LIMIT_REDIS_TOKEN` | Redis REST endpoint and token (Upstash-compatible). When set, rate-limit counters are shared atomically across instances. |
| `RATE_LIMIT_REQUIRE_SHARED` | Set to `true` to **disable expensive operations** (model calls, GitHub fan-out) when no shared store is configured, instead of silently using per-instance counters. |
| `CACHE_REDIS_URL` / `CACHE_REDIS_TOKEN` | Optional shared cache for repository inspections. Falls back to the `RATE_LIMIT_REDIS_*` credentials when omitted. |

## Security and privacy

### What Atlas will and won't read from other people's repositories

- It never asks for private repository access or passwords.
- Entry and API source files (for example `server.js`, `src/index.js`, `app/api/**`) are listed with their role, but **their contents are never fetched or shown**.
- Paths such as `.env*`, `*secret*`, `*token*`, `*credential*`, `*.pem` and `*.key` are never requested, and are skipped when choosing manifests.
- Previews (manifests and deployment/CI configuration only) pass through a linear-time redactor that masks common token formats, `KEY=value` assignments, URL credentials and private-key blocks. **Redaction is best effort, not a guarantee.**
- Saved research snapshots keep only technology, architecture and fingerprint summaries, never file previews.

### API limits and client identity

| Route | Limits |
|---|---|
| `POST /api/research` | 5 requests per minute per client, 60 per minute overall, 2 concurrent model calls, 8 KB body, 600-character question |
| `POST /api/for-you` | 10 requests per minute per client, 120 per minute overall, 8 KB body, up to 5 GitHub profiles |

Both routes accept only `application/json` (415 otherwise), refuse browser-declared cross-site requests (403), and give up on a request body that stalls for 5 seconds (408). Project text sent to the model is escaped so it cannot close the evidence fence.

Rate limits are keyed by client IP. A header the platform does not overwrite can be forged, so Atlas trusts only: the header named by `TRUSTED_IP_HEADER` when set; on Vercel, `x-vercel-forwarded-for` or `x-real-ip`; otherwise the **last** `x-forwarded-for` hop only when `TRUST_PROXY_XFF=true` and a trusted reverse proxy overwrites/appends the header. A bare `x-real-ip` is not trusted off-platform. Without a trusted proxy configuration, all requests share the `unknown` client key; configure your deployment proxy explicitly before exposing the API publicly.

Counters use a pluggable store (`lib/rate-limit-store.js`). The default in-memory adapter is per server instance and is **not** global protection; every response reports its scope via `X-RateLimit-Scope: local|shared`. Configure `RATE_LIMIT_REDIS_URL`/`RATE_LIMIT_REDIS_TOKEN` to use an atomic Redis counter shared by all instances. If `RATE_LIMIT_REQUIRE_SHARED=true` and no shared store is configured, expensive operations return `503` instead of silently relying on per-instance limits. A shared-store outage fails closed for expensive operations and falls back to the local limiter (with `X-RateLimit-Degraded: true`) for cheap per-client limits.

Malformed requests consume a per-client abuse budget but never the global/model quota: body validation happens before the global limiter and the concurrency gate.

### Dependencies

Direct production dependencies are pinned in `package.json` (Next.js 15.5.x, React 19.2.x, `openai` 6.49.0) and `package-lock.json` is committed, so CI and deployments use reproducible `npm ci` installs. After changing a dependency, run `npm install` where there is network access and commit the lockfile. Run `npm run audit:prod` and check the official Next.js advisories before deploying.

## Development

**Stack:** Next.js 15, React 19, Node.js, JavaScript and JSX only, CSS, and the GitHub REST API. There is no TypeScript source or `tsconfig.json`; `npm run verify:js` enforces that.

**Tests:** `npm test` runs `node:test` suites for scoring, retrieval, redaction, repository heuristics, the local and shared rate-limit stores, the cache abstraction, the AI provider, request-body caps, dataset integrity, browser storage and revisions, the GitHub inspector (against a mocked GitHub) and both API routes. No network or API keys are needed. `npm run test:e2e` runs Playwright browser tests for the homepage, explorer, project pages, Hidden Gems, For You, the research workspace (including cross-tab conflicts), responsive navigation and the API contracts.

**Linting:** `npm run lint` uses ESLint 9 with `next/core-web-vitals`, React hooks, accessibility and import rules, plus `no-undef`/`no-unused-vars`. `npm run lint:fix` applies safe fixes. Build output, dependencies and Playwright artifacts are ignored.

**GitHub calls:** every request has an 8 second timeout and at most one jittered retry for network errors or 5xx responses. At most four outbound requests run concurrently per instance, and a slot is handed directly to the next waiter so the limit cannot be exceeded. Successful inspections are cached for an hour (keyed by repository, full/light mode and a cache version), failures for five minutes, and stale evidence is served when a refresh fails or a quota cooldown is active. A quota-exhaustion header (`x-ratelimit-remaining: 0`) starts a cooldown until the reset time. `/intelligence` samples 12 distinct repositories per request with an 8 second page budget; unfinished inspections keep running and populate the cache. Evidence age is shown on the page.

**Caching:** `lib/cache.js` provides a TTL cache with namespaced, versioned keys and a pluggable store. The default is in-memory per instance; set the Redis variables for a shared cache. Light and full inspections never share a cache entry.

**Browser storage:** research entries carry a `revision`. Saving checks the revision you opened; if another tab changed the entry, Atlas shows a conflict and requires an explicit reload or overwrite instead of silently discarding notes. Entries deleted elsewhere are not recreated. Corrupt storage loads as empty, quota errors are reported, and legacy entries without a revision migrate safely.

### AI provider

`lib/ai-provider.js` calls the Responses API and falls back to Chat Completions only for `404`/`405`/`501`. Timeouts, auth failures, rate limiting, empty output and unexpected response shapes all produce a safe message; raw provider errors are never returned or logged with secrets. No matching projects means no model call. Live BharatCode compatibility depends on the deployment's credentials and model identifier (`BHARATCODE_MODEL`); unit tests use a deterministic mock, so live gateway compatibility is not proven by CI.

### CI

GitHub Actions runs `atlas-ci.yml` on Node 20 and 22:

```text
npm ci → verify:js → verify:data → lint → test → build → audit:prod
```

A second job installs Chromium and runs the Playwright suite against a production build, uploading traces, screenshots and the HTML report on failure. Workflows use read-only `contents` permission, dependency caching, concurrency cancellation, timeouts and no production secrets. A separate `atlas-audit.yml` also runs `npm run audit:prod` weekly and on demand so a newly published advisory is visible without blocking unrelated pull requests.

### Deployment

Atlas is a standard Next.js app: `npm ci && npm run build && npm start`. It needs no database. Set the optional variables in your platform and probe `/` for health. Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`) are set in `next.config.mjs`; add a `Content-Security-Policy` suited to your host if needed.

For a multi-instance or serverless deployment, configure a shared Redis REST store and, if strict global quotas are required, set `RATE_LIMIT_REQUIRE_SHARED=true`. On Vercel the platform headers are trusted automatically; elsewhere set `TRUSTED_IP_HEADER` or `TRUST_PROXY_XFF` explicitly. Vercel preview deployments build the same way; a pending preview is not evidence of success — check the deployment status and the resulting URL.

## Limitations and roadmap

Atlas is intentionally not a full source-code security auditor. Repository analysis is based on bounded public evidence, not exhaustive source ingestion.

Possible future work:

- server-side research accounts
- PostgreSQL with pgvector
- embeddings and semantic similarity
- deeper source-level architecture analysis
- AI-generated repository explanations
- historical GitHub intelligence
- automated architecture diagrams
- repository-to-repository implementation diffing

## Repository

[`aayush-as69/BharatCode-Atlas`](https://github.com/aayush-as69/BharatCode-Atlas)


### Operational notes

- **Status codes:** The root loading boundary was removed so `notFound()` and `redirect()` are decided before streaming. Unknown project ids return `404`; legacy `p001`-style ids return `307` to the stable id. Both are covered by Playwright tests against a production build.
- **Shared protection:** Per-instance counters are explicitly labelled (`X-RateLimit-Scope`). Configure the Redis store for real global quotas; in-memory limits are a development/single-instance safeguard only.
- **AI gateway:** The researcher tries Responses, then Chat Completions only for unsupported endpoints. Live BharatCode compatibility must be checked with the deployment's own credentials; CI uses mocks. Never commit keys.
- **Research notes:** Notes live only in browser storage and use revision-based conflict handling. Entries deleted in another tab are not silently recreated when a stale editor attempts to save.
- **Release gate:** Run `npm ci && npm run verify:js && npm run verify:data && npm run lint && npm test && npm run build && npm run audit:prod && npx playwright test` before merging. A successful local build does not prove real upstream API or Vercel behaviour.
