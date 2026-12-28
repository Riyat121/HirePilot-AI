# HirePilot

HirePilot helps job seekers research openings, compare them with a résumé and prepare applications for review. Each opportunity keeps its source link so you can check the listing and application instructions before contacting an employer.

## What you can do

- Upload a PDF résumé up to 5 MB and choose roles, locations, experience, work modes and employment type.
- Follow live research progress, inspect search queries and filter opportunities. Raw search results remain unverified.
- Review match scores, eligibility conflicts, missing details and evidence for publicly listed recruitment contacts.
- Edit drafts, preview the attachment and approve individual applications. Gmail connection and final send confirmation are separate steps.

## Architecture

| Directory | Responsibilities |
| --- | --- |
| [client](client) | React, Vite and Tailwind CSS dashboard with server-sent events |
| [server](server) | Express API, Google OAuth, MongoDB sessions, Mongoose models and LangGraph.js workflows |
| [shared](shared) | URL normalization and application sending rules shared by browser and server |
| [searxng](searxng) | Local search engine settings and secret initialization for Docker Compose |

Multer accepts the PDF in memory. pdf-parse extracts text and Gemini returns structured résumé data validated with Zod. MongoDB stores the original attachment privately. LangGraph coordinates two research paths using Groq and SearXNG. One starts with job listings and researches employers after verification. The other looks for hiring announcements with application emails. Cheerio and optional Playwright rendering extract public evidence. The workflow merges and deduplicates opportunities before drafting. A separate job board search supports Greenhouse, Lever, Ashby and optional SerpAPI.

## Local setup

Use Node.js 24 with npm, a running MongoDB instance and Docker with Compose. Install Chrome for the browser smoke test. Run commands from the repository root. Compose runs SearXNG only.

### 1. Install dependencies and start search

```sh
npm ci --prefix client
npm ci --prefix server
node searxng/init.mjs
docker compose up -d
docker compose ps
```

Open [local search](http://127.0.0.1:8080) to check SearXNG. Keep the server/compat workspace alongside the backend manifest during installation.

### 2. Configure the backend

Copy [server/.env.example](server/.env.example) to `server/.env` if it does not already exist. Use a dedicated development database. Keep credentials out of the frontend.

| Setting | Local configuration |
| --- | --- |
| MONGODB_URI | Use the example for local MongoDB or supply your own connection string |
| GEMINI_API_KEY, GROQ_API_KEY | Supply provider keys and check the configured models are available to your accounts |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Create a Google web client using the [Google setup guide](server/GOOGLE_SETUP.md) |
| SESSION_SECRET, GMAIL_TOKEN_KEY | Generate two independent values with the command below, one per variable |
| GMAIL_TEST_MODE | Keep true. This restricts delivery to your own account and can still send real mail |

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

Register both redirect URIs exactly as shown.

```text
http://localhost:5000/api/auth/google/callback
http://localhost:5000/api/auth/gmail/callback
```

### 3. Run the application

In separate terminals run `npm run dev --prefix server` and `npm run dev --prefix client`. Check [API health](http://localhost:5000/api/health), then open [HirePilot](http://localhost:5173) and sign in. Use localhost consistently for OAuth. Start with a nonpersonal sample document. Analysis sends résumé text to Gemini and the workflow can send relevant profile and job data to Groq.

## Hosting

Follow the [Vercel, Render and Atlas deployment guide](DEPLOYMENT.md) for production origins, OAuth callbacks, protected search and free-tier limits.

## Testing and operations

```sh
npm test --prefix server
npm run build --prefix client
docker compose config --quiet
```

The backend suite uses temporary MongoDB instances and mocked delivery. The first run may download a MongoDB binary. Live provider checks need separate opt-ins and can consume quota. Search coverage varies with upstream availability.

See [workflow details](server/WORKFLOWS.md), [job discovery](server/JOB_DISCOVERY.md), [SearXNG troubleshooting](searxng/README.md) and the [phase 1 report](PHASE_1_REPORT.md). Review the [production audit](PRODUCTION_AUDIT.md) before public hosting or external delivery. The production backend starts with `npm start --prefix server` and requires HTTPS for secure session cookies.
