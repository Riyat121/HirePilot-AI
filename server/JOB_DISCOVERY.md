# Job discovery

Run the server from the server directory so dotenv loads server/.env. Install the dependencies in both server and client using npm ci. Start each with npm run dev.

After upload and analysis succeed, the browser opens #jobs and calls POST /api/jobs/discover with a JSON body containing resumeId. Retry repeats discovery without resubmitting the PDF. A direct JSON search is also supported.

```json
{
  "roles": ["Software Engineer", "Product Manager"],
  "location": "India",
  "experience": "Senior level",
  "workMode": "Flexible"
}
```

Use experience "Any" and workMode "Flexible" for an explicit broad search. No posting-age cutoff is applied. Pass optional numeric page and pageSize (1 to 100) for server pagination. Without them the browser paginates the entire snapshot.

The response includes total, confirmed, unverified, jobs, disabled, unavailable and diagnostics. Counts refer to the complete snapshot. A nonempty missing list flags a job whose selected preferences cannot be verified. The UI hides those jobs until the user opts in. Disabled sources have no configuration. A platform in unavailable means one or more of its feeds failed. HTTP 503 indicates that all feeds failed or storage failed. Searches combine current board responses with unexpired Google search snapshots. Job documents are upserted by URL and scheduled for removal at their stated deadline or 24 hours after the last match, whichever comes first.

## Sources

The configured public boards require no credentials. Copy the board settings from .env.example into .env to change the defaults. Each entry is a public board slug followed by a colon and a display name. Use an empty setting to disable a platform. Only listed boards are queried. See the [Greenhouse](https://developers.greenhouse.io/job-board.html), [Lever](https://github.com/lever/postings-api) and [Ashby](https://developers.ashbyhq.com/docs/public-job-posting-api) documentation.

Google Jobs via SerpAPI is the primary provider. Copy your [private key](https://serpapi.com/manage-api-key) into SERPAPI_API_KEY in server/.env and restart the backend. Never set the key in Vite. India requests use engine=google_jobs, gl=in, hl=en and location=India or the selected city. The Remote location defaults to India. No resume text or contact fields are sent. Missing credentials disable only SerpAPI.

For multiple locations or modes, pass locations and workModes as arrays instead of the singular fields. The upload form sends repeated location and workMode fields. The server combines selected roles and modes in one query per location. The same matching rules run on all sources.

Identical Google searches share a promise within a running server and reuse successful results in MongoDB for SERPAPI_CACHE_HOURS (default 12). Errors and partial searches are not cached. SERPAPI_MAX_PAGES defaults to 1 and accepts up to 3. Each additional Google page costs a separate request. The UI paginates the combined snapshot locally. Lever uses skip and limit. Greenhouse and Ashby supply full board snapshots.

SERPAPI_MONTHLY_LIMIT defaults to 250 attempted requests per UTC calendar month in the configured MongoDB database. Failed requests count conservatively. The limit does not track other applications, databases or the provider's billing cycle. Use a lower limit if you share the account. Public boards remain active if the budget runs out.

## Matching and tests

Run `node scripts/checkGoogleJobs.js` from server with the API key configured for a live Frontend Developer India search. It uses the configured database, checks for application links, and verifies that repeating the search uses the cache without consuming another request.

Jobs must match a requested role or supported title alias. Conflicting locations are excluded. Bangalore and Bengaluru are treated as equivalent. Known conflicting work modes or seniority are excluded. Missing information stays unspecified. Experience levels are estimated from titles and stated years. Skill tags are keyword matches in descriptions and may include preferred skills. Listings with dates in the last seven days rank first. Undated listings can still appear. Providers may leave expired postings online without deadlines.

Run node scripts/auditJobs.js to test strict and broad India searches, stage totals and pagination using real listings and a temporary database. This calls configured providers including SerpAPI if enabled. Each terminal line shows counts before and after each stage. Filter order is invalid data, inactive listings, title, location, work mode, experience and duplicates. Each rejection counts once.

Run npm test for the offline upload and missing configuration checks. To exercise live public feeds in PowerShell, run the following from server with Chrome installed.

```powershell
$env:LIVE_JOBS = '1'
npm test
Remove-Item Env:LIVE_JOBS
```

The browser test uses temporary MongoDB storage and the existing local Gemini fixture. All vacancies come from public boards. The number of listings varies. SerpAPI is disabled in this test to avoid using quota.
