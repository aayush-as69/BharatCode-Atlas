<div align="center">

# BharatCode Atlas

**What should I investigate next, and what can I learn from how other teams built it?**

A project-discovery and research workspace for the BharatCode Build League.
Explore the Build League project corpus, compare how teams built their projects, and keep your own research notes.

[![Atlas CI](https://github.com/aayush-as69/BharatCode-Atlas/actions/workflows/atlas-ci.yml/badge.svg)](https://github.com/aayush-as69/BharatCode-Atlas/actions/workflows/atlas-ci.yml)
[![Dependency audit](https://github.com/aayush-as69/BharatCode-Atlas/actions/workflows/atlas-audit.yml/badge.svg)](https://github.com/aayush-as69/BharatCode-Atlas/actions/workflows/atlas-audit.yml)
![Next.js 15.5](https://img.shields.io/badge/Next.js-15.5-black?logo=next.js)
![React 19.2](https://img.shields.io/badge/React-19.2-149eca?logo=react)
![Node.js 20+](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white)
![JavaScript only](https://img.shields.io/badge/JavaScript-only-f7df1e?logo=javascript&logoColor=black)

[Quick start](#quick-start) · [Features](#features) · [Configuration](#configuration) · [Security](#security-and-privacy) · [Deployment](#deployment) · [Landing page](landing/index.html)

</div>

---

## Table of contents

- [Overview](#overview)
- [Features](#features)
- [Tech stack](#tech-stack)
- [How it works](#how-it-works)
- [Quick start](#quick-start)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [API](#api)
- [Security and privacy](#security-and-privacy)
- [Testing and CI](#testing-and-ci)
- [Deployment](#deployment)
- [Project structure](#project-structure)
- [Documentation](#documentation)
- [Limitations and roadmap](#limitations-and-roadmap)
- [Repository](#repository)

## Overview

BharatCode Atlas turns the public Build League project list into something you can study. It indexes every published
project (294 at the last sync), reads bounded public evidence from each GitHub repository to infer its technologies and
architecture, and lets you compare implementations side by side and keep structured research notes. An optional AI
Researcher answers questions grounded in the Atlas records it retrieves.

Atlas keeps BharatCode's published facts separate from its own derived analysis, and never presents its scores as
official BharatCode classifications.

## Features

| | |
|---|---|
| **Explore** | Search, filter by signal, sort and page through the full corpus. Categories, rankings and hidden-gem discovery. |
| **For You** | Recommendations from your interests and, optionally, up to five public GitHub profiles. No sign-in. |
| **Repository intelligence** | Technology and architecture signals read from dependency manifests, file paths and READMEs, with the evidence shown next to each claim. |
| **Compare** | Put 2–4 projects side by side: source metrics, architecture layers, technologies and evidence. |
| **Research workspace** | Study status, notes, questions, ideas and learning goals, saved in your browser with conflict detection across tabs. |
| **AI Researcher** | Ask a question and get an answer grounded in retrieved Atlas records, citing projects by rank and name. |

### Pages

| Route | Page |
|---|---|
| `/` | Home |
| `/explore` | Searchable, filterable project explorer |
| `/categories` | Projects grouped by category |
| `/rankings` | Atlas research-signal rankings per category (not official awards) |
| `/hidden-gems` | Under-noticed projects (minimal and duplicate rows handled) |
| `/intelligence` | Architecture fingerprints sampled from live repository inspections |
| `/for-you` | Personal recommendations |
| `/projects/[id]` | Project page with repository intelligence |
| `/compare` | Side-by-side comparison of 2–4 projects |
| `/research` | Your research workspace |
| `/ai-researcher` | AI Researcher |

## Tech stack

| Area | Technology |
|---|---|
| Framework | Next.js 15.5 (App Router), React 19.2 |
| Language | JavaScript and JSX only (enforced by `npm run verify:js`), plain CSS |
| Data | Static dataset in `data/projects.json`, GitHub REST API for repository evidence |
| AI | `openai` SDK 6.49 against an OpenAI-compatible BharatCode endpoint (Responses API, Chat Completions fallback) |
| Optional shared state | Redis REST (Upstash-compatible) for rate limits and cache |
| Testing | `node:test`, Playwright (Chromium desktop and mobile) |
| Tooling | ESLint 9 (`next/core-web-vitals`), GitHub Actions |

No database is required.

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

```mermaid
flowchart LR
  DS[(data/projects.json)] --> APP[Next.js pages]
  APP --> GH[lib/github.js<br/>repository inspector]
  GH -->|bounded public evidence| GHA[GitHub REST API]
  GH --> CACHE[lib/cache.js<br/>memory or Redis REST]
  APP --> API1[POST /api/research]
  APP --> API2[POST /api/for-you]
  API1 --> SEARCH[lib/search.js retrieval] --> AI[lib/ai-provider.js<br/>BharatCode model]
  API2 --> GHA
  API1 & API2 --> RL[lib/rate-limit.js<br/>memory or Redis REST]
  APP --> LS[(Browser localStorage<br/>research notes)]
```

### Repository intelligence

Atlas does not pretend that a keyword badge is a complete code audit. The inspector reads public repository metadata,
file paths, dependency manifests and README text, in that order of trust:

1. **Dependency manifests** (strongest): exact names parsed from `package.json`, `requirements.txt`, `pyproject.toml`,
   `go.mod` and `Cargo.toml`, only from their real dependency sections.
2. **File paths**: matched by path segment, never raw substring.
3. **README terms** (weakest): anyone can write anything in a README.

From these it produces technology signals, architecture signals, dependency evidence, an architecture hypothesis and an
architecture fingerprint. It is evidence-backed heuristic analysis, not a manual code review.

### Compare

Compare shows BharatCode votes, captured GitHub stars, community score, Atlas relevance, the hidden-gem signal,
architecture layers, technologies and the evidence behind each detection. The goal is to understand **how
implementations differ**, not to rank which is "better".

### Research workspace

Each entry holds why you saved it, what you want to learn, architecture notes, useful technologies, ideas to adapt,
questions, personal notes, a collection and a status (To Study, Studying, Learned, Applied). Entries live in your
browser's `localStorage`; no account is required.

Entries carry a `revision`. Saving checks the revision you opened; if another tab changed the entry, Atlas shows a
conflict and requires an explicit reload or overwrite instead of silently discarding notes. Entries deleted elsewhere
are not recreated. Corrupt storage loads as empty, quota errors are reported, and legacy entries without a revision
migrate safely.

### AI Researcher

Questions are tokenized (stopwords dropped, short technical terms such as `rag`, `llm` and `ocr` kept, a few synonyms
expanded) and matched against the corpus, with name matches weighted above description matches. Up to 12 retrieved
records are passed to the configured model as fenced, **untrusted** data, and shown next to the answer so you can
inspect them. Without a configured model you still get the retrieved projects and an explanatory message; no matching
projects means no model call.

`lib/ai-provider.js` calls the Responses API and falls back to Chat Completions only for `404`/`405`/`501`. Timeouts,
auth failures, rate limiting, empty output and unexpected response shapes all produce a safe message; raw provider
errors are never returned or logged with secrets. Unit tests use a deterministic mock, so live gateway compatibility
depends on the deployment's own credentials and `BHARATCODE_MODEL` and is not proven by CI.

### Data integrity

- Descriptions are truncated at the source (about 190 characters), so description-based signals only see that text.
- Rows carry `quality_flags`: `duplicate_repo` when several entries share a repository, and `minimal_description` when
  the text is too short to score. Hidden gems skips minimal rows and shows each shared repository once.
- Project ids derive from the repository (`owner-repo`, with `-2`, `-3` for repeats), not from rank, so they survive
  re-syncs. Unknown ids return `404`; old `p001`-style links return `307` to the stable id.

Refresh the dataset with `npm run data:sync`. It parses the BharatCode project page, decodes HTML entities once,
assigns ids, adds quality flags, validates the result (unique ids and ranks, numeric fields, GitHub URLs) and only then
writes `data/projects.json`. `npm run verify:data` runs the same validation on the committed file. Field reference:
[`data/README.md`](data/README.md).

## Quick start

**Prerequisites:** Node.js 20 or newer (CI runs 20 and 22) and npm.

```bash
git clone https://github.com/aayush-as69/BharatCode-Atlas.git
cd BharatCode-Atlas
npm ci
cp .env.example .env.local   # optional; every variable is optional
npm run dev
```

Open the local Next.js server it prints (`http://localhost:3000` by default). Everything works without configuration;
add the [optional variables](#configuration) to raise GitHub limits or enable AI answers.

For a production build:

```bash
npm run build
npm start
```

## Configuration

Copy [`.env.example`](.env.example) to `.env.local` (git-ignored). Every variable is optional.

| Variable | Purpose | Default |
|---|---|---|
| `GITHUB_TOKEN` | Raises GitHub API limits for repository inspection, `/intelligence` and For You. Without it GitHub allows 60 requests per hour per IP and those features degrade to a clear "rate limit" message. | — |
| `BHARATCODE_API_KEY` | Enables AI Researcher answers. | — |
| `BHARATCODE_BASE_URL` | Model API base URL. | `https://bharatcode.ai/api/model/v1` |
| `BHARATCODE_MODEL` | Model name. | `qwen-3.8-27b` |
| `TRUSTED_IP_HEADER` | A request header that **your own proxy or CDN always sets** to the real client IP (for example `cf-connecting-ip`). Used for per-client rate limiting. | — |
| `TRUST_PROXY_XFF` | Set to `true` only when a trusted reverse proxy appends `x-forwarded-for`. Atlas then uses the **last** hop. | `false` |
| `RATE_LIMIT_REDIS_URL` / `RATE_LIMIT_REDIS_TOKEN` | Redis REST endpoint and token (Upstash-compatible). When set, rate-limit counters are shared atomically across instances. | — |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Used for the rate-limit store and cache when the `RATE_LIMIT_*` / `CACHE_*` variables are not set. | — |
| `RATE_LIMIT_REQUIRE_SHARED` | `true` **disables expensive operations** (model calls, GitHub fan-out) when no shared store is configured, instead of silently using per-instance counters. | `false` |
| `RATE_LIMIT_PREFIX` | Key prefix for rate-limit counters in Redis. | `atlas:rl` |
| `CACHE_REDIS_URL` / `CACHE_REDIS_TOKEN` | Shared cache for repository inspections. Falls back to the rate-limit (then Upstash) credentials. | — |
| `CACHE_REDIS_PREFIX` | Key prefix for cache entries in Redis. | `atlas:cache` |

`VERCEL` is set by the Vercel platform; when present, Atlas trusts the platform's client-IP headers (see
[API limits and client identity](#api-limits-and-client-identity)).

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Next.js development server |
| `npm run build` / `npm start` | Production build / serve it |
| `npm test` | Unit and route tests (`node:test`), no network or keys needed |
| `npm run test:e2e` | Playwright browser tests against a production server on port 3100 (build first) |
| `npm run test:e2e:install` | Install Chromium for Playwright (once) |
| `npm run lint` / `npm run lint:fix` | ESLint / apply safe fixes |
| `npm run verify:js` | Enforce the JavaScript-only rule (no `.ts`/`.tsx`, `tsconfig.json` or `next-env.d.ts`) |
| `npm run verify:data` | Validate `data/projects.json` |
| `npm run data:sync` | Re-download and rebuild the dataset from the BharatCode project page |
| `npm run audit:prod` | `npm audit --omit=dev --audit-level=high` |

Before sending a change:

```bash
npm ci && npm run verify:js && npm run verify:data && npm run lint && npm test && npm run build && npm run audit:prod && npm run test:e2e
```

A successful local build does not prove real upstream API or Vercel behaviour.

## API

| Route | Body | Limits |
|---|---|---|
| `POST /api/research` | `{ "question": "…" }` | 5 requests per minute per client, 60 per minute overall, 2 concurrent model calls, 8 KB body, 600-character question |
| `POST /api/for-you` | `building` (text), `interests` (up to 12), `github` / `githubProfiles` (up to 5 profiles) | 10 requests per minute per client, 120 per minute overall, 8 KB body |

Both routes accept only `application/json` (415 otherwise), refuse browser-declared cross-site requests (403), and give
up on a request body that stalls for 5 seconds (408). Every response reports its rate-limit scope in
`X-RateLimit-Scope: local|shared`. The routes are covered by `test/routes.test.mjs` and `e2e/api.spec.js`.

## Security and privacy

### What Atlas will and won't read from other people's repositories

- It never asks for private repository access or passwords.
- Entry and API source files (for example `server.js`, `src/index.js`, `app/api/**`) are listed with their role, but
  **their contents are never fetched or shown**.
- Paths such as `.env*`, `*secret*`, `*token*`, `*credential*`, `*.pem` and `*.key` are never requested, and are skipped
  when choosing manifests.
- Previews (manifests and deployment/CI configuration only) pass through a linear-time redactor that masks common token
  formats, `KEY=value` assignments, URL credentials and private-key blocks. **Redaction is best effort, not a
  guarantee.**
- Saved research snapshots keep only technology, architecture and fingerprint summaries, never file previews.
- Project text sent to the model is escaped so it cannot close the evidence fence.

### API limits and client identity

Rate limits are keyed by client IP. A header the platform does not overwrite can be forged, so Atlas trusts only: the
header named by `TRUSTED_IP_HEADER` when set; on Vercel, `x-vercel-forwarded-for` or `x-real-ip`; otherwise the
**last** `x-forwarded-for` hop only when `TRUST_PROXY_XFF=true` and a trusted reverse proxy overwrites/appends the
header. A bare `x-real-ip` is not trusted off-platform. Without a trusted proxy configuration, all requests share the
`unknown` client key; configure your deployment proxy explicitly before exposing the API publicly.

Counters use a pluggable store (`lib/rate-limit-store.js`). The default in-memory adapter is per server instance and is
**not** global protection. Configure `RATE_LIMIT_REDIS_URL`/`RATE_LIMIT_REDIS_TOKEN` to use an atomic Redis counter
shared by all instances. If `RATE_LIMIT_REQUIRE_SHARED=true` and no shared store is configured, expensive operations
return `503` instead of silently relying on per-instance limits. A shared-store outage fails closed for expensive
operations and falls back to the local limiter (with `X-RateLimit-Degraded: true`) for cheap per-client limits.

Malformed requests consume a per-client abuse budget but never the global/model quota: body validation happens before
the global limiter and the concurrency gate.

### GitHub calls and caching

Every GitHub request has an 8 second timeout and at most one jittered retry for network errors or 5xx responses. At
most four outbound requests run concurrently per instance, and a slot is handed directly to the next waiter so the
limit cannot be exceeded. Successful inspections are cached for an hour (keyed by repository, full/light mode and a
cache version), failures for five minutes, and stale evidence (kept up to six hours) is served when a refresh fails or
a quota cooldown is active. A quota-exhaustion header (`x-ratelimit-remaining: 0`) starts a cooldown until the reset
time. `/intelligence` samples 12 distinct repositories per request with an 8 second page budget; unfinished
inspections keep running and populate the cache. Evidence age is shown on the page.

`lib/cache.js` provides a TTL cache with namespaced, versioned keys and a pluggable store: in-memory per instance by
default, or Redis REST when configured. Light and full inspections never share a cache entry.

### Security headers

`next.config.mjs` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy:
strict-origin-when-cross-origin`, a `Permissions-Policy` that disables camera, microphone and geolocation, and a
`Content-Security-Policy` of `frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'`. There
is no `script-src` directive because Next.js emits inline bootstrap scripts; add a nonce-based script policy suited to
your host if you need one. The `X-Powered-By` header is disabled.

### Dependencies

Direct production dependencies are pinned in `package.json` (Next.js 15.5.29, React 19.2.9, `openai` 6.49.0) and
`package-lock.json` is committed, so CI and deployments use reproducible `npm ci` installs. After changing a dependency,
run `npm install` where there is network access and commit the lockfile. Run `npm run audit:prod` and check the
official Next.js advisories before deploying.

## Testing and CI

```bash
npm test                  # node:test suites, no network or API keys
npm run test:e2e:install  # once
npm run build
npm run test:e2e          # Playwright, Chromium desktop and mobile, port 3100 (PLAYWRIGHT_PORT overrides)
```

**Unit and route tests** (`test/`) cover scoring, retrieval, redaction, repository heuristics, the local and shared
rate-limit stores, the cache abstraction, the AI provider, request-body caps, configuration, dataset integrity, browser
storage and revisions, the GitHub inspector (against a mocked GitHub) and both API routes.

**End-to-end tests** (`e2e/`) cover the homepage, explorer, project pages (including `404` and legacy-id redirects),
Hidden Gems, For You, the research workspace (including cross-tab conflicts), responsive navigation, accessibility checks and the
API contracts.

**CI.** [`atlas-ci.yml`](.github/workflows/atlas-ci.yml) runs on Node 20 and 22:

```text
npm ci → verify:js → verify:data → lint → test → build → audit:prod
```

A second job installs Chromium and runs the Playwright suite against a production build, uploading traces,
screenshots and the HTML report on failure. Workflows use read-only `contents` permission, dependency caching,
concurrency cancellation, timeouts and no production secrets. [`atlas-audit.yml`](.github/workflows/atlas-audit.yml)
also runs `npm run audit:prod` every Monday and on demand, so a newly published advisory is visible without blocking
unrelated pull requests.

## Deployment

Atlas is a standard Next.js app with no database:

```bash
npm ci && npm run build && npm start
```

Set the optional variables in your platform and probe `/` for health. There is no `vercel.json`, `render.yaml` or
Dockerfile in this repository; Vercel works with its default Next.js settings, and the client-IP handling above
recognises it automatically.

For a multi-instance or serverless deployment, configure a shared Redis REST store and, if strict global quotas are
required, set `RATE_LIMIT_REQUIRE_SHARED=true`. Elsewhere than Vercel, set `TRUSTED_IP_HEADER` or `TRUST_PROXY_XFF`
explicitly. Vercel preview deployments build the same way; a pending preview is not evidence of success — check the
deployment status and the resulting URL.

### Operational notes

- **Status codes:** there is no root loading boundary, so `notFound()` and `redirect()` are decided before streaming.
  Unknown project ids return `404`; legacy `p001`-style ids return `307` to the stable id. Both are covered by
  Playwright tests against a production build.
- **Shared protection:** per-instance counters are labelled (`X-RateLimit-Scope`). Configure the Redis store for real
  global quotas; in-memory limits are a development/single-instance safeguard only.
- **AI gateway:** check live BharatCode compatibility with the deployment's own credentials; CI uses mocks. Never
  commit keys.
- **Research notes:** notes live only in browser storage and use revision-based conflict handling.

## Project structure

```text
BharatCode-Atlas/
├── app/                    # Next.js App Router pages
│   ├── api/research/       # POST /api/research (AI Researcher)
│   ├── api/for-you/        # POST /api/for-you (recommendations)
│   ├── explore/ categories/ rankings/ hidden-gems/ intelligence/
│   ├── for-you/ projects/[id]/ compare/ research/ ai-researcher/
│   └── layout.js, page.jsx, error.jsx, not-found.jsx, globals.css
├── components/             # Nav, ProjectCard, StudyButton, CompareStudyButton
├── lib/                    # dataset, search, signals, GitHub inspector, heuristics, redaction,
│                           # rate limiting, cache, AI provider, research prompt and storage
├── data/                   # projects.json (source data) and its README
├── scripts/                # sync-projects, verify-data, verify-js
├── test/                   # node:test suites and helpers
├── e2e/                    # Playwright specs
├── landing/index.html      # static landing page
├── .github/workflows/      # atlas-ci.yml, atlas-audit.yml
├── next.config.mjs         # security headers
└── playwright.config.js
```

## Documentation

- [`data/README.md`](data/README.md) — dataset fields and how to rebuild it
- [`landing/index.html`](landing/index.html) — static landing page
- [`.env.example`](.env.example) — configuration template

## Limitations and roadmap

Atlas is intentionally not a full source-code security auditor. Repository analysis is based on bounded public
evidence, not exhaustive source ingestion.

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
