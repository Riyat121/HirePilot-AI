# HirePilot production readiness audit

**28 December 2026 · Release decision — hold public deployment and external Gmail sending.**

## Phase 1 update

See [the remediation report](PHASE_1_REPORT.md) for versions, tests and limits. Production advisories dropped from 11 to zero. The full server audit dropped from 15 to zero. A production-only Windows install passed npm start, MongoDB health and protected-route checks. The two standalone checks now use signed test identities through the real callback and Mongo sessions. Default suite 52 passed and 3 opt-in skips. With live checks enabled 54 of 55 passed. The SearXNG query returned no results during CAPTCHA and rate-limit restrictions. Public deployment and external sending remain on hold.

A restricted demo with sample documents and mocked mail is feasible. The main release risks are temporary research state, insufficient operational controls for private data and expensive work, and the gap between local OAuth configuration and a verified production application. A successful build alone does not resolve these risks.

The original read-only audit changed no application code, data, configuration or containers. No deployment or email submission took place. All Gmail delivery tests used injected mocks. No credential values, resume content, addresses or user identifiers are included here.

## Original audit evidence and limits before phase 1

Inspected the React/Vite client, shared validation and sending rules, Express middleware and routes, MongoDB models and indexes, LangGraph nodes, provider clients, extraction and browser access controls, Compose files, tests, diagnostic scripts and operations notes. Used clean temporary copies without the workspace .env, Node 24.21.0 on Windows and temporary MongoDB for tests. Live opt-in checks received selected provider configuration only. Read aggregate counts and index metadata from the configured database. Actual hosting, OAuth publishing, provider billing settings, database backup policy and Linux behavior were unavailable for inspection.

| Check | Outcome |
|---|---|
| Lockfile installs | Both npm ci installs passed with lifecycle scripts disabled. An offline server install with --omit=dev also passed. No dependency changes applied. |
| Production build | Client npm run build passed in 1.19 s, 39 modules. JS 287.82 kB (88.75 kB gzip), CSS 25.90 kB (6.24 kB gzip). No separate client test, lint or server build script exists. |
| Backend production smoke | ESM app and Google Gmail API method imported with production dependencies. With NODE_ENV=production, anonymous upload, job discovery, agent run, search test and mail send routes returned 401. AI test returned 404. No credentials or confirmation accompanied these requests. |
| node --test --test-concurrency=3 | 55 tests, 52 passed, zero failed, three opt-in skips. Elapsed 163.5 s. |
| Opt-in rerun | LIVE_GROQ=1, LIVE_PLANNER=1, LIVE_SEARCH=1, LIVE_JOBS=1 on groq, queryPlanning, search and upload test files. 11 passed in 44.8 s including all three skipped tests. **55 distinct registered tests passed** across both runs. The counts overlap. |
| Live results | Groq JSON and text passed. Planner generated 21, 20, 21 and 21 focuses for Frontend Developer, Software Developer, Product Designer and Data Analyst respectively. Software Developer also used one fallback. SearXNG returned 27 results from google cse and duckduckgo. The optional live board path passed in Chrome. |
| Coverage boundaries | Chrome exercised uploads, errors, cancellation and confirmation for matched and review jobs. Several route tests inject a session through server/testSupport/authenticatedApp.js. OAuth exchanges, refresh and Gmail submissions are mocked. The upload test stubs Gemini and forces research offline before testing board fallback. No single live sign-in → real resume → real Gmail test occurred. |
| Docker | Compose validated. Existing SearXNG service running. One docker stats sample measured 0.33% CPU and 131.9 MiB used under a 3.528 GiB Docker limit. This is not peak demand. |
| Security advisories | npm audit reported zero client findings and 15 server package findings including dev dependencies (4 critical, 8 high, 3 moderate). Production-only results are below. |

## Current implementation status

| Area | Demonstrated functionality | Incomplete or unverified |
|---|---|---|
| Frontend | Google account gate, form validation, PDF preview, preference selectors, streamed progress, candidate cards, filters, manual board pagination, editable drafts, confirmation and receipt UI | Research state, selected PDF object URL and unsaved edits live in the browser. Refresh loses the workspace. No authenticated resume or draft library. Agent cards are filtered in memory. |
| Auth | Verified Google ID token and email, OAuth state, nonce, PKCE, session rotation, signed HTTP-only Lax cookie and MongoStore. Separate Gmail consent checks the same Google identity. | Production callbacks, secure cookies behind TLS, live Gmail grant, revocation and refresh need staging verification. No user-facing session management or account erasure. |
| Resume and Gemini | Single in-memory PDF up to 5 MiB, MIME/name, header, trailer and readability checks. Structured extraction, Zod validation, source checks and per-user/model/text reuse. | Text-only PDFs required. No OCR or malware scanning. Raw text goes to Gemini. Uploaded bytes, text and profile are retained. |
| Discovery | Initialization fans out into job-first research and email-first announcement searches. LangGraph joins both and runs draft writing. Job-first includes planning, prioritized search, extraction, verification, adaptive research and recruiter lookup. | Graph execution tied to one request, no durable checkpoint or resumable SSE event log. Branch diagnostics can be incomplete when providers or deadlines interrupt a run. |
| Providers | Greenhouse, Lever, Ashby and SerpAPI remain available through manual board discovery. Public cache, bounded retries, deduplication, source counters and partial provider failures implemented. | Board coverage depends on configured employers. Remote maps to India in the SerpAPI query builder. A board match does not prove vacancy availability. |
| Website extraction | JSON-LD, static HTML, restricted browser rendering, optional Groq interpretation, evidence and failure counts. Public-address checks, pinned IPv4, redirect checks, robots and domain pacing exist. | Browser host allowlist currently empty. No live Linux sandbox test. Login walls, blocked engines, dynamic API-dependent pages and incomplete sites reduce coverage. |
| Verification and contacts | Weighted suitability, hard conflicts, explicit country lists, deadline checks, evidence-backed recruitment contacts, MX checks, portal-only rules and per-company caching. | Country and instruction parsing are heuristic. Remote alone does not identify residence or work authorization. DNS cannot confirm mailbox delivery. Fresh vacancy availability is not fetched again at dispatch. |
| Writing and delivery | Groq selects resume facts, server renders text, saves revisions and resets approval. Explicit, single-message review is separate from dispatch. Original PDF and portfolio checked. | Common subject and length formats only. Manual addresses need user judgment. Live provider acceptance and inbox delivery unverified. No automatic or bulk mailing. |

## P0 — release blockers

| Finding and evidence | Release condition |
|---|---|
| **Production routing is not provisioned.** Production startup passed locally. Express serves no client assets and Compose supplies search only. | Package server including its compat workspace alongside shared. Build the client and configure TLS and an unbuffered same-origin /api proxy. Test in Linux staging. |
| **Identity, privacy and provider terms.** Google production redirects and public publishing are unverified. Gemini receives the full cleaned resume. Groq receives selected skills, employment, projects and job text. No retention, export, erasure or provider disclosure workflow beyond limited UI text was found. | Use sample data until provider terms and region permit the intended processing. Publish the privacy notice and deletion process, obtain appropriate consent, verify OAuth and define encrypted backups and retention. [Gemini terms](https://ai.google.dev/gemini-api/terms) explicitly caution against personal data on covered unpaid services. Confirm the project's actual billing and applicable regional terms. |
| **Workflow state disappears.** server/src/services/recruiterReplay.js retains 25 runs process-wide for 30 minutes. Older runs can be evicted sooner. A new instance or restart loses job authorization context. MongoDB-backed sessions and drafts survive but actions depend on that context. | Persist owner-scoped run, job, contact, eligibility and deferred-work records with explicit expiry. Test reload, restart, concurrent users and routing across instances. A single instance only mitigates routing for a short demo. |
| **Unbounded public cost and resource exposure.** Authentication exists, but no per-user admission limit, tenant budget, upload concurrency cap or bounded queue depth was found. Search, PDF parsing, third-party calls and rendering share a process. /api/search/test remains mounted for signed-in production users. | Add account and IP throttles, account-level concurrency and budgets, global admission control, deadlines, egress restrictions and a kill switch. Restrict diagnostic routes. Exercise overload and cancellation before open signup. |
| **External delivery recovery.** Draft lock, application reservation, Gmail dispatch and receipt updates are separate writes. A crash can leave a sending lock without a receipt. An ambiguous outcome deliberately blocks resubmission. The UI relabels an old sending receipt after two minutes without repairing storage. | Keep real external delivery disabled until there is a restricted reconciliation procedure, durable attempt history, crash tests and a verified recovery path. Never automatically resend an uncertain outcome. Test with mocked provider timeouts and post-acceptance persistence failures. |

## Data and authorization audit

Read-only snapshot of the configured MongoDB. Counts are point-in-time observations, not a production sizing baseline.

| Collection | Records | Finding |
|---|---:|---|
| resumes | 14 | **13 without an owner**. All 14 contained file.data. This verifies field presence, not byte integrity for every historical file. |
| emaildrafts | 6 | **5 without an owner**. Unique resumeId + jobId and userId indexes present. |
| resumeanalyses | 3 | Keyed by hash. Current analysisService.js includes user ID, model and text in the key. Profiles have no independent owner field. |
| accounts / sessions / applications | 1 / 0 / 0 | Session expiry TTL and application user index present. No historical delivery receipts available for a live reconciliation check. |
| jobs / jobsearchcaches | 0 / 0 | Public listing URL uniqueness and purge TTL, search cache expiry TTL present. These are shared provider records, not a user's saved research results. |

The ownerless records are a migration and retention issue. No cross-account disclosure was demonstrated. Quarantine legacy data and require proof of ownership or fresh upload. Never assign everything to the first account. Back up before migration and test restores. No records were altered.

- **Ownership.** server/src/app.js gates private APIs. Resume load and discovery filter by user, agent actions check ownsRun and delivery checks the snapshot owner again. Several service filters are conditional on a supplied userId, and owner fields are optional. Make owner identity mandatory for private repository methods and models. Separate privileged offline scripts from the web runtime. Test two simultaneous accounts with each other's identifiers on every route.
- **Storage.** server/src/models/Resume.js stores the PDF as a private-by-projection Buffer alongside raw text. select:false is not field encryption. The attachment points to the resume and filename. Delivery reads the original bytes and checks a content digest. Local disk persistence is unnecessary. MongoDB's [16 MiB BSON limit](https://www.mongodb.com/docs/manual/reference/limits/) leaves limited headroom for the 5 MiB PDF, up to 8 MiB text and metadata. Add actual token, expansion and page limits. Consider private object storage with immutable versions and deletion policies as volume grows.
- **Session security.** Eight-hour cookie, production Secure and __Host- prefix, SameSite=Lax, Mongo TTL, Origin and X-HirePilot checks for writes. Trust one proxy only where it is actually trusted. Startup currently logs configuration issues and listens before the database is ready. Public health can include database errors. Return minimal public health, separate readiness and sanitize internal error details. Avoid callback query strings and resume data in logs.
- **Email safety.** server/src/services/delivery.js checks owner, revision, approval fingerprint, portal rules, recipient, geography and deadline. shared/sendPolicy.mjs limits review exceptions to missing information with fresh acknowledgement. A two-minute session confirmation is rechecked. Only the latest preview is held per session. Editing a different tab can invalidate confirmation. The frontend permits manually entered addresses with warnings. Link recipient changes to audit history and retain the confirmation facts.
- **Idempotency.** The draft is atomically locked, then a unique application _id derived from userId and jobId is reserved. Concurrent clicks were tested with a mocked transport. The Gmail POST has retries disabled. jobId includes source URL, title, company, location and application URL. The same vacancy can produce different IDs across sources or revisions. A self-only submission and a recruiter submission share the same key. Use a stable provider opening identifier and separate test and production stores. A Gmail ID means API acceptance only.

## Additional smoke checks

These are separate from the registered Node tests. They ran in temporary storage.

| Script under server/scripts | Result |
|---|---|
| checkGoogleJobs.js | Passed. 10 live SerpAPI listings with links, repeated lookup hit the cache. |
| auditResearch.js | Passed accounting and deduplication assertions. Frontend Developer had 21 successful searches out of 21. Software Developer had 20 successes and one failure out of 21. This measures requests, not job matches. |
| auditJobs.js | Phase 1 passed. Previously received 401. Now checks the sign-in boundary before live authenticated discovery and pagination. |
| checkResearchUI.js | Phase 1 passed. Previously stalled at the account gate. Now authenticates the browser before checking upload, SSE, activity and results. |
| auditRecruiter.js and benchmarkDiscovery.js | CLI diagnostics requiring a saved verified-job export or an analyzed resume ID. No suitable public export was supplied. Did not run these against private records or trigger a writing workflow in the configured database. |

## Infrastructure and configuration

### Local assumptions to remove or configure

| Component | Observed behavior | Production requirement |
|---|---|---|
| client/vite.config.js and client/src | Vite proxies /api to http://localhost:5000 in development. API calls use VITE_API_URL or a relative path. Navigation uses #jobs. | Serve client/dist at the root. Put API behind the same HTTPS origin. Leave VITE_API_URL unset there. For a separate same-site API set its public origin at build time and test cookies, popups, CSRF, proxy redirects and streaming. Never place secrets in VITE variables. |
| server/src/config/env.js | Missing PORT defaults to 5000. Missing CORS_ORIGIN defaults to http://localhost:5173. npm start and npm run prod enforce production. Direct server.js invocation defaults to development. | Supply the host's port and exact public frontend origin without a trailing slash. Use production mode explicitly. |
| server/src/services/googleAccount.js | OAuth base is currently localhost, fallback http://localhost plus API port. | Supply the public API origin, not an internal container name. Use HTTPS. |
| compose.yaml and searxng/settings.yml | Official searxng/searxng:latest, loopback port 8080, HTML and JSON, 6–9 s upstream timeout, limiter off, private instance, read-only settings and cache volume. | Pin an image version or digest, keep private, add health checks, resource limits and controlled egress. Use a separate secret for each environment. |
| server/src/services/extraction/render.js | Requires installed Chrome via playwright-core channel chrome. The loopback proxy at port 0 intentionally prevents browser networking. | Keep browser isolation. A separate VM or container needs Chrome and system libraries installed, non-root sandbox support and sufficient shared memory. |
| Provider clients | Fixed official Google, board API, SerpAPI and ATS endpoint URLs, configured company slugs, local service URLs in test harnesses. | Allow necessary HTTPS and DNS including MX lookups. Validate engine and board availability from the intended hosting region. Keep local URLs confined to development. |

**Environment inventory.** The local server has the authentication, database, Gemini, Groq, SerpAPI and SearXNG inputs. PORT and CORS_ORIGIN are absent and currently defaulted. No public production environment was available to verify. Do not copy developer credentials into production.

| Variables | Release setting |
|---|---|
| NODE_ENV, PORT, CORS_ORIGIN, OAUTH_BASE_URL, TRUST_PROXY_HOPS | production, assigned port, exact frontend and API HTTPS origins, 1 only for one protected proxy, otherwise review topology. |
| MONGODB_URI | Dedicated least-privileged database and credentials, TLS, network policy, monitored backups and restore testing. Configured local app uses a remote SRV URI. |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET, GMAIL_TOKEN_KEY | Production Web client. Independent session secret of at least 32 characters and Base64 key decoding to 32 bytes. Share across replicas, protect in a secret manager and plan rotation. Startup validates presence and lengths, not provider authorization. |
| GMAIL_TEST_MODE | Currently true. Keep real provider access isolated. **Self-only mode still sends real email when confirmed.** Use mocks for zero-send testing. Only explicit false permits other recipients. There is no independent global mail-off switch. |
| GEMINI_API_KEY, GEMINI_MODEL, GROQ_API_KEY, GROQ_MODEL | Separate production quotas, permitted data processing and tested models. Groq defaults to openai/gpt-oss-20b. Gemini needs an explicit model. |
| SEARXNG_URL, SEARXNG_SECRET | Current loopback works on the Docker host. A containerized API should use http://searxng:8080 on a private service network. Supply SEARXNG_SECRET to search through its own protected environment. searxng/init.mjs creates a local secret on first use. |
| SERPAPI_API_KEY, SERPAPI_MONTHLY_LIMIT, SERPAPI_CACHE_HOURS, SERPAPI_MAX_PAGES, GREENHOUSE_BOARDS, LEVER_BOARDS, ASHBY_BOARDS | Optional fallback settings. Verify subscription and employer coverage. The internal cap is not a provider entitlement. |
| EXTRACTION_BROWSER_HOSTS, RESEARCH_*, EXTRACTION_*, EMAIL_FIRST_*, ADAPTIVE_*, RECRUITER_*, VERIFICATION_GROQ_CALLS, MATCH_*, WORKFLOW_MAX_RETRIES | Tune against measured workload. Leave browser hosts empty until Linux tests pass. Use server/.env.example and server/src/config/env.js for accepted ranges. |

The production smoke test verified /api/ai/test is absent. The workflow, manual research, drafts, Gmail and board routes are authenticated in production. The search diagnostic route is also available to authenticated users. The main agent workflow is not development-only.

### Google and Gmail release checklist

1. Use separate Google Cloud projects or clients for staging and production. Enable Gmail API. Set Branding, Audience, support contacts, verified domains, public homepage, privacy and deletion instructions. Review [Google sensitive scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification).
2. Register a Web application. For a same-origin deployment at https://hirepilot.example the exact redirect URIs would be `https://hirepilot.example/api/auth/google/callback` and `https://hirepilot.example/api/auth/gmail/callback`. Replace the example host throughout. Match scheme, hostname, port and path exactly. Local setup is documented in server/GOOGLE_SETUP.md.
3. Keep openid and email separate from the optional [sensitive gmail.send permission](https://developers.google.com/workspace/gmail/api/auth/scopes). Request no inbox access. An external project in Testing normally gets a [seven-day refresh token](https://developers.google.com/identity/protocols/oauth2) when requesting Gmail access. Complete applicable verification and publishing before broad access.
4. Validate consent, same-account enforcement, reconnect, revocation and session expiry in staging. AES-256-GCM protects stored OAuth tokens with account-bound associated data. Protect the key separately. Disconnect removes the local grant before attempted provider revocation. Logout does not disconnect Gmail. No live account grant was attempted here.
5. Preserve explicit per-message approval and final confirmation. Use a simulated transport for delivery failure drills and never use the live send endpoint as a health check.

## Capacity, timeouts and provider failure handling

A production-mode Node process measured **236 MiB RSS** after import and anonymous guard checks, before resume parsing, browser launch or real research. The Docker sample above is a separate measurement. No sustained load, CPU saturation, memory peak or p95 latency has been measured. These are starting allocations, not capacity guarantees.

- **Pilot sizing.** Start at 2 vCPU and 4 GiB RAM for one active research run, private SearXNG and a separate managed database, with browser extraction off. Evaluate 4 vCPU and 8 GiB or a separate browser worker for rendering or multiple users. Limit whole workflows first. Run 1, 2 and 5 simultaneous sample jobs, measure CPU, peak RSS, event loop lag, queue delay, upstream errors, PDF parsing and MongoDB latency before increasing admission.
- **Memory.** PDF upload, parser copy, extracted text, MIME message and Base64URL encoding can coexist. A 5 MiB PDF expands to about 6.7 MiB in MIME before the Gmail envelope encoding. Automatic draft creation loads metadata only. The website cache holds up to 150 entries, company cache 100, and research snapshots 25. Caps are entry counts, not byte budgets. The browser keeps all progress events and the final result.
- **Search.** Three shared SearXNG starts in flight per scheduler, 1.2 s spacing, 12 s timeout, one retry and up to two extra planning rounds by default. Target 50 candidates. Email-first gets six queries, 14 pages and 55 s by default, with query count also depending on role count. Per-company work has its own calls. There is no deployment-wide admission queue.
- **Extraction.** Four workers, 65 pages, depth one, four child links per page, 8 s request timeout, one retry and 100 s total by default. Page reads cap at 2.5 MB. Robots, IPv4 pinning, redirect checks and pacing reduce risk. Add network-level deny rules for private destinations and metadata, plus container isolation. JS rendering prefetches up to four permitted same-origin scripts and blocks other requests. Many fully dynamic sites will still fail. Follow [Playwright sandbox guidance](https://playwright.dev/docs/docker).
- **Other phases.** Adaptive research defaults to 25 s. Recruiter research gets 80 s, two companies concurrently and 40 s per company. Groq writing loops through eligible jobs. These timings overlap in part and do not constitute a guaranteed total deadline.
- **SSE.** client/src/App.jsx sets 510 s initially, resets to recruiter budget plus 30 s during recruitment and 90 s on writing progress. Manual actions allow 150 s. Board fallback allows 30 s. server/src/utils/progressStream.js supports POST streaming and abort on connection close, without replay, event IDs or periodic heartbeats. For a pilot disable proxy buffering, allow multipart overhead above 5 MiB and test long idle gaps and disconnects. Prefer durable runs with reconnectable progress to increasing HTTP deadlines indefinitely.
- **LLMs.** Gemini uses 15 s requests with up to three transient attempts, separate quota errors and bounded invalid-response handling. Groq has 15 s calls, up to two retries on transient failures and bounded Retry-After handling. Planning has deterministic fallback. Verify real [Groq organization limits](https://console.groq.com/docs/rate-limits) and [Gemini limits](https://ai.google.dev/gemini-api/docs/rate-limits). No cross-worker token governor or enforced spend ceiling exists. Provider-level token reports may miss failed attempts.
- **Boards.** Independent all-settled calls isolate provider failures. SerpAPI uses cached results, atomic monthly reservations and a default internal limit of 250 attempts with 12-hour caching. Direct feeds use 12–18 s timeouts. Confirm the live plan, handle provider schema changes and limit concurrent board fan-out.
- **Gmail.** Access token refresh precedes dispatch. A 30 s send timeout is distinct from acceptance. Explicit 4xx failures can be retried after fresh confirmation. Unknown responses are not retried. [Gmail quota documentation](https://developers.google.com/workspace/gmail/api/guides/quotas) lists 100 units per messages.send. Account sending restrictions also apply. Do not equate the API quota to a safe send volume.

## P1 — important improvements

1. **Isolation and account lifecycle.** Add negative tests with two real test sessions, cross-account resume IDs, guessed execution IDs, deferred contacts, stale approvals and conflicting tabs. Exercise logout across tabs, account switches and reconnect denial. Confirm no old account's application history is displayed after a switch. Keep authorization server-side.
2. **Operational visibility.** Emit privacy-filtered run IDs, branch durations, queue depth, token usage, provider health, blocked-domain rates and indeterminate delivery counts. Alert on DB loss and stale reservations. Do not log OAuth codes, session cookies, full URLs with queries or candidate data. Restrict scripts that print contacts or read a resume by ID outside the web guard.
3. **Workload hardening.** Enforce response byte limits for external feeds, PDF page and decompression limits, per-user job caps and cancellation propagation. Add heartbeat and graceful draining. Isolate the browser from the API and secrets. Pin Node, package-manager, Chrome and image versions. Add CI for production-only startup, browser sandbox and backup restore.
4. **Data quality.** Require sourced country evidence for restrictive postings, preserve uncertain status, address conflicting board vs official data and avoid over-merging distinct openings at one employer. Explain stale availability before sending. Test application instructions, partial feeds and board schema drift against permitted real pages.
5. **UI safety and recovery.** Offer per-user resume and draft retrieval, persistent run status, failed-send reasons and reconciliation guidance. Lock delivered drafts in the editor. Expose whether a receipt was self-only. Keep the manually supplied recipient warning and unresolved eligibility checkbox. Add pagination beyond the latest 100 application records.
6. **Documentation and test reliability.** Keep the two authenticated smoke scripts in CI, align server/src/agents/contracts.js with the actual graph, and explicitly distinguish the mock delivery suite from self-only live mode. Add a reproducible CI matrix for offline and consented provider tests.

## P2 — optional improvements

- Add OCR only after reviewing processing cost, document safety and consent. Keep a clear scanned-PDF error in the meantime.
- Add accessibility checks, mobile and keyboard regression coverage, filtering and virtualized long activity histories.
- Offer provider reliability and cost dashboards. Tune rank weights against a labeled set of permitted jobs. Add more boards only when measured coverage warrants it.
- Consider private object storage for large PDF collections and a static CDN if pilot usage justifies additional infrastructure.

## Recommended deployment architecture

**Pilot** — one HTTPS hostname, a reverse proxy serving client/dist and forwarding /api to a private Node process, MongoDB Atlas for durable storage, private SearXNG on the same VM or private network. Disable optional JS rendering initially. Only expose HTTPS publicly. Restrict administrative access. Keep staging credentials, database and OAuth clients separate. A single process reduces routing issues but does not remove the persistence blocker.

**Public service** — introduce durable, owner-scoped runs before horizontal scaling.

```text
Browser → HTTPS proxy → static client
                     → authenticated Express API → MongoDB sessions, drafts, approvals, receipts
                                                 → durable research queue and event history
                                                       ↓
                                              bounded LangGraph workers
                                               ├─ private SearXNG
                                               ├─ isolated browser and extraction
                                               └─ approved model and job providers

User confirmation → authenticated delivery service → Gmail API
```

Research workers should not receive Gmail credentials. Keep dispatch outside LangGraph and never enqueue unattended email. MongoDB leases and event records can be evaluated before adding a separate queue service. Use a public TLS certificate, encrypted backups, private networking, outbound policy, centralized secrets and an explicit denial of external sending in staging.

## Estimated monthly hosting cost

USD planning estimates before tax, domains, network overages, browser workers, backup extras, support and API consumption. Provider rates and regional availability can change. The installed API keys do not disclose billing plans. No paid resources were created.

| Option | Base estimate | Tradeoff |
|---|---:|---|
| Local sample-data demo | $0 incremental hosting | Existing hardware, private Docker search and temporary database. Best immediate option. No uptime guarantee. |
| Free cloud experiment | $0 if eligible | [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) A1 allowance where available plus Atlas Free. Capacity shortages and idle reclamation apply. Verify ARM-native PDF dependencies, image support and browser compatibility. Keep Chrome rendering disabled initially. |
| Small x86 pilot | $24/month compute with free DB, roughly $31–54/month with Flex | [DigitalOcean Basic](https://www.digitalocean.com/pricing/droplets) 2 vCPU / 4 GiB at $24. [MongoDB Atlas](https://www.mongodb.com/pricing) Free offers 512 MB. Flex pricing starts near $0.01/hour and can reach $30/month. Confirm backups and region before using private data. |
| Production starting point | About $81/month or more | $24 compute plus Atlas Dedicated from $56.94/month. Budget more for separate workers, redundancy, backups, observability and model tokens. This single-host estimate is not HA. |

At maximum uploads, 512 MB gives only about 100 PDFs before text, indexes, drafts, sessions and caches. Actual capacity depends on compression and document sizes. Free storage is suitable for sample data, not a backup strategy. [Render Free](https://render.com/docs/free) spins down idle services and has shared instance-hour limits. Avoid using it as the sole home of volatile workflow state and browser workers.

Prefer free infrastructure for development. For real applicant data, choose a model processing agreement appropriate to the data even if it costs money. Estimate API costs from measured calls per successful application, prompt and output tokens by model, retry rates and the number of uncached searches. Record cost per completed run before forecasting public traffic.

## Deployment roadmap and release gates

1. **Inventory and isolate.** Preserve the current workspace, create a separate staging database and OAuth project, classify legacy records, document data flows and assign owners for privacy, security and operations. Verify a restore without modifying live records.
2. **Reproduce a safe build.** Pin runtime versions and repeat phase 1 audits, production-only installation, tests and authenticated smoke checks in CI. Require clean production boot in Linux with no development dependencies.
3. **Secure the boundary.** Set public origins and HTTPS, deploy only to a future isolated staging environment after approval, enforce secure cookies and known proxy trust, remove diagnostic exposure, set request budgets and validate database readiness. Confirm cross-account denial with two identities.
4. **Make research recoverable.** Persist snapshots, evidence, deferred companies and event history. Restart mid-run and resume from a second worker. Confirm no duplicate analysis or sending. Verify a browser reload recovers the same owned draft and PDF.
5. **Validate providers and capacity.** Run synthetic vacancy, quota, outage, load and cancellation drills. Confirm search stays private. Verify Linux Chrome only on approved hosts. Establish SLOs and queue caps using p95 measurements.
6. **Validate mail separately.** Complete Google requirements. Use a mocked transport through consent, approval, attachment changes, double-click, timeouts and recovery drills. Inspect mock MIME bytes and persisted receipts. Any later live test requires a separate explicit confirmation. Never use a real message as a readiness probe.
7. **Release gradually.** Require sign-off on all P0 conditions. Start with a small invited cohort, monitor failure and cost metrics, and retain rollback artifacts. On uncertainty pause admission and delivery, drain workers, reconcile attempts and restore the prior compatible version. Never replay unresolved messages during rollback.

**Decision gate:** No public deployment until the P0 conditions are demonstrated. No production changes were made during this audit.
