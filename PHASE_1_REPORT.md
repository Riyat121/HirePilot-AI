# HirePilot phase 1 remediation

28 December 2026 · Windows · Node 24.21.0 · npm 11.19.0

## Before and after

| Scope | Before | After |
| --- | --- | --- |
| Server production | 11 affected entries including 2 critical, 8 high and 1 moderate | 0 |
| Server including development | 15 entries including 4 critical, 8 high and 3 moderate | 0 |
| Client production | 0 | 0 |
| Startup | Production alias required cross-env and plain start defaulted to development | Both scripts enter production before importing the app |
| Job discovery smoke | 401 from anonymous POST | Authenticated discovery, diagnostics and pagination passed |
| Chrome smoke | Timed out at sign-in | Authenticated upload, research stream, activity, filtering and mobile layout passed |

Counts are npm package entries. Several parents inherit each underlying advisory. Zero means no findings reported against the tested lockfile at scan time. No forced audit fix was used.

## All 11 production entries

| Severity | Affected entries | Dependency path and resolution |
| --- | --- | --- |
| Critical | mongodb, mongoose | Mongoose 8.24.15 constrained the driver to 6.20.x. Mongoose 9.13.7 and the explicit ~7.9.0 driver range resolve to 7.9.1, shared with connect-mongo 6.0.0. The 7.9 line covers the SRV, timeout isolation and OIDC findings. |
| High | cheerio, cheerio-select, css-select, htmlparser2, domutils | Cheerio 1.2.0 uses domutils directly, via htmlparser2 10.1.0 and via cheerio-select 2.1.0 and css-select 5.2.2. Replaced 3.2.2 with upstream 4.1.2 for traversal, feed and deep-tree resource handling. |
| High | parse5, parse5-htmlparser2-tree-adapter, parse5-parser-stream | Cheerio uses parse5 directly and through adapter 7.1.0 and stream 7.1.2. Moved 7.3.0 to 8.1.1 for the malformed surrogate handling fix. |
| Moderate | css-what | cheerio-select and css-select used 6.2.2. Pinned 8.1.0 for selector depth and serialization fixes. |

Registry advisory references by affected implementation

- MongoDB driver — GHSA-qmhq-mh7j-xr7c, GHSA-77w5-j825-v4qm, GHSA-c5cf-gf4q-92vj
- domutils — GHSA-42h4-gpjh-8xhf, GHSA-qx47-vpjg-465w, GHSA-f3vc-4w2g-4762, GHSA-5pwf-qwq7-cwxj, GHSA-pvqx-4ghw-x6gp, GHSA-67qx-9g9r-35qr
- parse5 — GHSA-wp8c-jm64-5g84
- css-what — GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff

## Compatibility decisions

- Reviewed the [Mongoose 9 migration guide](https://mongoosejs.com/docs/migrating_to_9.html). Use the tested Node 24 runtime. Test storage moved from mongodb-memory-server 10.4.3 to 12.1.0. Regression runs used MongoDB 7.0.24 in disposable instances. Confirm the deployed server version and exercise staging before rollout.
- A clean npm tree required gcp-metadata 7.0.1 for the driver's optional peer. Google Auth keeps 9.3.0 and Gemini's auth library keeps 8.1.2. No SDK upgrades for LangGraph, Groq, Gemini, Playwright, Google Auth or Gmail.
- Declined npm's proposed Cheerio downgrade to 0.22.0. A direct major override broke extraction with a missing isTag function. The private server/compat workspace re-exports the patched npm alias domutils-upstream and restores node predicates from domhandler. Include this directory when copying manifests for npm ci. The lock records upstream independently. Keep the scoped overrides under review until Cheerio supports these versions directly. Tests cover HirePilot's usage, not every upstream API.
- nodemon 3.1.14 used minimatch 10.2.6. A scoped override resolves 11.0.28 after 11.0.8 still reported a low advisory. Verified watcher configuration with --dump.
- Removed cross-env 7.x. Run npm start or npm run prod in server with shared available alongside it. Use npm run dev for local HTTP development. Starting successfully does not validate production OAuth secrets or configure public routing.

## Smoke architecture

Both scripts bind loopback only and create isolated MongoDB instances. The harness replaces Google's code exchange and certificate retrieval in the test process. It signs a short-lived identity with an ephemeral key and checks PKCE. The real callback verifies the signature and nonce and establishes a session. Tests check anonymous denial, invalid OAuth state, rejected missing CSRF headers, authenticated input validation and disconnected Gmail. No test-only route or guard was added.

Run node scripts/auditJobs.js and node scripts/checkResearchUI.js <sample.pdf> <portfolio-url> from server in development mode. Use a nonpersonal PDF. The latter uses installed Chrome, client dependencies and live analysis/search services. Both checks can consume provider quota. The browser reads cloned SSE responses and compares job-first progress separately from merged results.

## Verification on the final dependency tree

| Check | Observed result |
| --- | --- |
| Server npm audit --omit=dev and npm audit | Zero each. npm ls --all passed. Workspace lockfile hash matched the test copy. |
| Client npm ci, npm run build and npm audit --omit=dev | Passed. 39 modules in 1.87 seconds. JS 287.82 kB, CSS 25.90 kB. Zero production findings. |
| Clean server npm ci --omit=dev then npm start | 215 packages installed. Production dependency tree valid. Confirmed absence of cross-env, nodemon, pdf-lib and mongodb-memory-server. Mongo health returned 200, anonymous agent run 401 and development AI test 404 even with development inherited by the launcher. |
| node --test --test-concurrency=3 | 52 passed, 0 failed, 3 skipped in 44.05 seconds. |
| LIVE_GROQ, LIVE_PLANNER, LIVE_SEARCH and LIVE_JOBS enabled | 54 of 55 passed in 53.16 seconds. Live Groq text and JSON passed and all four planning roles produced 21 queries each. SearXNG returned HTML without an expected article. An earlier trial timed out at 15 seconds. The isolated retry also failed. A direct check of the same public query returned HTTP 200 with zero HTML articles and zero JSON results. DuckDuckGo reported CAPTCHA and Google CSE reported suspension for too many requests. The live assertion remains intact. |
| auditJobs.js | Passed. Entry-level remote produced 0 confirmed and 1 unverified. Flexible any-experience produced 3 confirmed and 1 unverified. Checked second page. |
| checkResearchUI.js | Passed with nonpersonal sample PDF, live providers and reduced research budgets. 322 results fetched, target 8 candidates, 50.33 seconds workflow time. One agent request, zero board fallback calls. |
| docker compose config --quiet | Exit 0. Existing SearXNG service running. No container changes. |

The suites overlap. No Gmail messages were submitted. Google sign-in responses were simulated at the provider boundary. Real Google consent, Gmail delivery, Linux hosting and the configured user database were outside these checks.

## Configuration and credential review

Scanned 149 files including the clean frontend output, excluding dependencies and private environment files. Checked eight configured secret values for copies and searched for common credential signatures. No matches found. server/.env and searxng/.env are local and covered by ignore rules. The workspace has no Git metadata, so tracked files and historical commits remain unverified. Repeat a history scan from the actual repository before release.

Local database, OAuth, session and encryption settings, Gemini, Groq and SearXNG secret checks found no missing required values. PORT and CORS_ORIGIN use defaults. OAuth is local and Gmail is self-only. Configure public HTTPS origins and proxy trust for the real host before deployment. No environment files were changed.
