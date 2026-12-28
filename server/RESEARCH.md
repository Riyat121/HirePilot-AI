# Job research

Start SearXNG from the repository root with `docker compose up -d`. Start the server from server with `npm run dev`. The existing MongoDB connection, an analyzed resume and NODE_ENV=development are required. Groq supplies query plans when available. Its deterministic fallback also works.

## Browser workflow

Run npm run dev in client as well. Submit Find Jobs once with a readable resume.
The browser requests text/event-stream on POST /api/resume/upload and then
POST /api/agents/run with the saved resumeId. Both endpoints still support JSON.
After streaming begins, check the terminal result or failure event even when HTTP
status is 200. Keep response buffering disabled on reverse proxies.

Research counts normalized links before filtering, unique candidates retained up to
the configured target, distinct queries executed, and distinct engines requested
(including unavailable ones). Duration covers the graph after upload. Open Agent
Activity for queries and engine issues. Candidate links open external pages.
Search job boards is a separate manual request that may consume SerpAPI credits.

Cancel closes the stream and stops further research. A shared Gemini analysis
already in progress may finish. Retry research uses the saved resume ID.
The workflow and manual board search require a Google session. See [Google setup](GOOGLE_SETUP.md) for configuration. Browser writes require the configured Origin and X-HirePilot header with value 1.

## Extraction and verification

The research node keeps original searchResults. Website extraction emits
extracting events and returns extractedJobs and extractionStats. Job verification
emits verifying events and returns verifiedJobs and verificationStats. The final
groqTokens value sums reported planning, extraction and title comparison tokens.
It excludes Gemini and calls without reported usage.

See server/.env.example for page, time, depth, domain delay and model limits.
The extractor allows public IPv4 HTTP(S) on default ports, checks redirects and
skips unavailable robots policies except missing files (404 or 410). It reads
JSON-LD and static HTML first. Successful parsed pages may be cached in memory for
five minutes. Set EXTRACTION_BROWSER_HOSTS only for explicitly permitted hostnames
with Chrome installed. The optional renderer uses isolated offline contexts and
preloads up to four permitted same-origin scripts. Pages requiring network APIs,
login or challenge completion may remain unreadable. Groq can fill gaps with
verbatim excerpts from public text. No application is submitted.

Default weights are role 35, skills 25, experience 20, location 10 and mode 10.
Unknown factors have null contributions. Hard conflicts override scores.
Missing skills mean absent from available resume evidence. The optional employmentType field accepts Any, Full-time, Internship, Part-time and Contract. Older records default to Any. Internships are reviewed under Any and excluded by Full-time. Unknown types require review for a specific preference.
ISO deadlines without times use end of day UTC. Matches indicate suitability.
Availability stays unknown unless a closure or expired deadline is found.
Groq can compare ambiguous titles without sending resume content. Its output
cannot grant eligibility or establish availability.

For a live browser check from server, run the following with Chrome installed,
Docker SearXNG running and valid Gemini and Groq credentials. This submits the
supplied PDF text to Gemini, uses public web searches, and saves the upload in
a temporary MongoDB instance. Use a PDF you are authorized to process.

```powershell
node scripts/checkResearchUI.js "path/to/resume.pdf" "https://your-portfolio.example.com" "Frontend developer"
```

## Source quality and supplemental research

Agent Activity groups blocked pages, failed extractions, recovery attempts and
verification reasons by domain. Excluded counts include rejected, expired and
suspicious records. MongoDB SourcePerformance stores only domain-level totals.
Cached reads do not affect history. Repeated refusals can defer additional pages
on that host. Original candidates remain visible. Shortlisted links favor direct
openings, company careers, public announcements and board links. The extractor
can fill missing fields via a permitted Greenhouse, Lever or Ashby published API
using the posting identifier. It never uses the API to work around a page block.

If fewer than ADAPTIVE_MIN_MATCHES jobs match or fewer than ADAPTIVE_MIN_RELEVANT
are matched or in review, one supplemental round can search up to ADAPTIVE_QUERIES
new queries. It processes at most ADAPTIVE_PAGES additional URLs. Its
ADAPTIVE_WEB_REQUESTS limit covers outbound page, robots, redirect, board API
and script requests. ADAPTIVE_BUDGET_MS limits additional work. Supplemental
research can therefore exceed the initial 50 candidates and 65 page budget.
The workflow retains the first pass if a follow-up fails. Set ADAPTIVE_QUERIES
to zero for a single pass. Inspect adaptiveReport and sourceDiagnostics on the
final response. No individual review records are retained in domain history.

## Recruiter research

After verification and any supplemental pass, recruiterResearch groups matched and relevant review
openings by company and checks role-specific instructions first. Closed, expired,
rejected, suspicious and unidentified-employer records cannot enter the agent. Review records require role evidence and no hard conflicts. A portal
instruction takes precedence over an address. The agent never sends mail.

The result includes recruiterContacts keyed by jobId and recruiterStats. The
recruiting SSE event contains counters only. Contacts stay in the workflow result
and dashboard, with a short-lived in-memory public page cache. Company and title
are the only job fields used for Groq query planning. Relevance prompts receive
short excerpts with addresses removed. Groq cannot provide an email or URL.

- published_for_role indicates an explicit job application address.
- published_for_recruitment indicates a company recruitment contact.
- needs_review indicates ambiguous intent, general contacts, uncertain company
  alignment or missing mail routing evidence.
- portal_only means the source specifies a portal or disallows emailed applications.
- not_found means no usable evidence was collected within the research limits.

Confidence is a rule-based evidence rating. MX checks only establish domain mail
routing. No SMTP probes or mailbox checks are performed. Jobs with a published
address divided by eligible jobs gives the job-level discovery rate. With no eligible jobs this rate is undefined.

Set RECRUITER_CONCURRENCY, RECRUITER_QUERIES, RECRUITER_PAGES,
RECRUITER_WEB_REQUESTS, RECRUITER_COMPANY_MS, RECRUITER_BUDGET_MS and
RECRUITER_CACHE_MS in server/.env to tune the limits. The existing SearXNG,
Groq and permitted browser settings are reused. The live browser check also
validates contact card counts and final recruiter progress.

## Replaying verification and recruiter research

Keep the final JSON from the result event or the default JSON response.
From server, run node scripts/auditRecruiter.js result.json for an offline
decision list. Add --live for employer-only SearXNG and page checks. Add
--recheck followed by the associated resume ID to rerun verification from
extractedJobs and stored analysis. This script disables Groq. The live trace
contains public queries, inspected URLs without parameters and contact evidence
links. Keep exported job records and audit output private.

The authenticated POST /api/agents/recruiter accepts only executionId and
jobId. The job card sends these references automatically. Eligible jobs are
retained in the server process for 30 minutes, up to 25 runs. Restarting the
server clears them. The endpoint rechecks eligibility and refreshes a single
company. It never takes a URL, company or eligibility flag from the caller.
The dashboard totals describe the automatic run. Individual searches update
the selected card. No contacts are eligible for automatic sending.

The recruiter timer starts at node entry. RECRUITER_BUDGET_MS controls this
independently of the earlier research deadlines. Browser timeout headroom
resets at the first recruiting event. Remaining time is measured when each
progress event is emitted. See RECRUITER_AUDIT.md for the independent replay.

## Postman

1. Use the id returned by a successful resume upload. Set it as the Postman variable resumeId.
2. Send POST http://localhost:5000/api/agents/run with Body → raw → JSON and Content-Type application/json.
3. Use the following body. Allow multiple minutes when engines are slow or multiple rounds are needed.

```json
{"resumeId":"{{resumeId}}"}
```

The response includes the execution ID, durationMs, completedSteps, planning status, searchQueries, researchStats, urls and searchResults. The results are unverified leads including aggregate search pages. A URL is not evidence of an active vacancy. Website extraction reads permitted public pages and records explicitly published application contacts. SearXNG sends public search terms to upstream engines.

Each result includes title, url, description, sourceDomain, engine, publishedDate (null when unavailable), query, strategy, jobRole and verified=false. The domain identifies the actual source. The strategy identifies the original search intent. Neither field asserts a job match.

## Counts and limits

- The planner appends queries on each pass. The researcher consumes only the new batch in ascending priority order. It gives each requested role and source a chance, then interleaves results across queries to avoid filling the list with a single page.
- Successful searches include valid empty responses. A query with some usable results can also report unavailable engines. failedQueries uses zero-based queryIndex into searchQueries. Engine occurrence counts include retry attempts. An internal status 424 means an upstream engine failure prevented usable results.
- resultsFetched counts normalized SearXNG hits. Removing irrelevantRemoved, duplicatesRemoved and overTarget yields uniqueUrls. Unavailable engines are listed separately. durationMs in researchStats measures cumulative research time. Top-level durationMs includes initialization and planning.
- target_reached means the candidate cap was met. insufficient means fewer URLs were available. A total outage returns HTTP 503 with SEARCH_UNAVAILABLE. No candidate URLs are invented.
- Configure server/.env and restart the backend to change defaults. RESEARCH_CONCURRENCY=3 (1–8), RESEARCH_DELAY_MS=1200 between starts, RESEARCH_TIMEOUT_MS=12000 per request, RESEARCH_RETRIES=1 (0–3), RESEARCH_TARGET=50 (1–500), RESEARCH_EXTRA_ROUNDS=2 (0–2). RESEARCH_ENGINES is a comma-separated list of SearXNG engine names. The default pool rotates pairs of duckduckgo, google cse, yahoo and bing. Engines reporting a block, rate limit or suspension pause for five minutes within the process.
- Execution logs contain counts and sanitized failures. Full results and query text are returned only in the development response, never logged by the workflow.

## Repeatable checks

Run `node --test test/jobResearch.test.js test/workflow.test.js` from server for offline checks using temporary MongoDB. Run `node scripts/auditResearch.js` for live planning and searches for Frontend Developer and Software Developer, India, entry level, remote. This uses Groq and SearXNG without storing data or visiting result URLs. Live counts vary.

## Parallel recruitment discovery

Run from server with an existing analyzed resume and live MongoDB, Groq and SearXNG configuration.

    node scripts/benchmarkDiscovery.js <resumeId>

Each run uses the same saved preferences for both branches and consumes live API quota. Job-first query counts exclude subsequent recruiter lookups, which appear separately in recruiterStats.searches. Email-first pages count successful public reads. Blocked requests are counted separately. Branch runtimes overlap. Strategy totals describe the initial run before merging and before manual continuations.

POST /api/agents/run streams emailFirst counters and opportunity previews when Accept is text/event-stream. Use the final merged records for decisions. The email-first branch requires direct application evidence on a permitted page. Unconfirmed employer identity or dates require review. The research workflow never sends email.

Use Resume research or POST /api/agents/resume with a JSON body containing executionId from the original run. This retries deferred company work only. The last 25 sessions are kept in memory for up to 30 minutes. Restarting the server clears them. Use the same server process for continuation.

## Application drafts

The emailWriting node runs after mergeDiscovery. Only eligible matched jobs with a published role or recruitment contact can start an automatic draft. Existing drafts are restored by resume and job ID. Other eligible openings support manual drafts. Published recruitment contacts can populate these drafts even when suitability needs review. Unconfirmed addresses remain empty. Declined, suspicious, expired and portal-only jobs cannot start a draft.

The authenticated POST /api/agents/drafts endpoint accepts executionId, jobId and action. Use generate with optional tone (professional, concise or friendly). Save needs subject, body and revision. Regenerate needs tone and revision. Approve and reject need revision. Actions are lowercase. All updates use the latest returned revision. Generation supports Accept text/event-stream and emits writing progress. Only save accepts an optional recipientEmail. Supply one email address or an empty string to clear it. Manual overrides survive reopening and regeneration. Any edit resets approval to pending. Attachment paths are server-controlled.

Groq ranks resume records and selects a short topic from the job description. The server validates that topic and assembles the final text from resume evidence. Review any instructions shown in the editor, including custom forms, questions, special subject formats and additional documents. Only common subject placeholders and word limits are recognized automatically. Approval only changes the stored review decision. See [Gmail delivery](GOOGLE_SETUP.md) for separate explicit confirmation.

MongoDB keeps drafts beyond the in-memory research session. Reopen them by rerunning research for the same resume ID and opening. The browser previews the original selected PDF locally.
