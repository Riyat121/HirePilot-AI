# Deploying HirePilot for a private demo

Use a [Vercel Hobby](https://vercel.com/docs/plans/hobby) personal project, two [Render Free web services](https://render.com/docs/free) and a [MongoDB Atlas Free cluster](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/). This targets zero infrastructure spend for low-volume personal testing. Account verification may still require a payment method. Stop if prompted for a card or upgrade. Do not enable paid model billing for this demo. Review the [production audit](PRODUCTION_AUDIT.md) before opening signups or external sending.

## 1. Choose stable origins

The examples below assume these names are available. Substitute the actual assigned HTTPS origins everywhere, without trailing slash or path.

| Service | Example |
| --- | --- |
| Frontend | https://hirepilot.vercel.app |
| Express | https://hirepilot-api.onrender.com |
| Protected search | https://hirepilot-search.onrender.com |

Use one stable frontend URL. Preview deployments have different origins and should not have production access. The browser makes credentialed requests directly to Render. A [Vercel external rewrite has a 120-second timeout](https://vercel.com/docs/limits) and can cut off long research streams.

**Browser limitation.** On unrelated free domains, cookies require SameSite=None and Secure. Browsers blocking third-party cookies can still lose the session after redirect. Test with those restrictions in mind. For reliable sessions use an existing shared registrable domain such as app.example.org and api.example.org over HTTPS, set COOKIE_SAME_SITE=lax and update the frontend, CORS and OAuth origins and callbacks together. Do not weaken browser protections, remove CSRF checks or put session IDs in URLs.

### Same-origin option without buying a domain

If signing in returns to the login screen while opening the API's /api/auth/me directly shows a user, the browser may be restricting third-party cookies. The API Docker image includes a separate frontend build with relative API paths. To use it, set CORS_ORIGIN and OAUTH_BASE_URL to the same public Render API origin, including https://, and redeploy. Use the Render origin as the app URL. Keep both Google callback URLs on Render. Set COOKIE_SAME_SITE to lax for this layout (update the Blueprint value if managing it there).

The root redirect in vercel.json sends visitors on client-nine-kappa-33.vercel.app to the Render app before the session check. Other Vercel deployment URLs still serve the standalone frontend and cannot make authenticated requests when the allowed origin is Render. Update the host and destination if your domains change. To return to split hosting, remove the redirect, restore the Vercel origin in CORS_ORIGIN and use the cookie settings above. Never copy a session token between hosts.

## 2. Atlas and Google

1. Create an Atlas Free cluster near the API region. Use a separate database user restricted to readWrite on hirepilot. Copy the Drivers connection string, encode password characters and specify the database, for example `mongodb+srv://USER:PASSWORD@CLUSTER/hirepilot?retryWrites=true&w=majority`. Keep TLS enabled.
2. In Atlas Network Access add only the API service's [outbound CIDR ranges](https://render.com/docs/outbound-ip-addresses) from Render's Connect menu. These ranges can be shared. Never use an unrestricted allowlist. The initial health check may fail until these ranges are added. Retry deployment after saving them.
3. Follow [Google setup](server/GOOGLE_SETUP.md) with a dedicated web OAuth client, Gmail API enabled and only designated test users. Request openid, userinfo.email and gmail.send. Use these [exact authorized redirect URIs](https://developers.google.com/identity/protocols/oauth2/web-server) with your real API host.

```text
https://hirepilot-api.onrender.com/api/auth/google/callback
https://hirepilot-api.onrender.com/api/auth/gmail/callback
```

The server handles redirects. No browser Google client secret or JavaScript origin is needed for this flow. Keep the app in Testing for a private demo. Public distribution needs a separate review of consent and verification requirements.

## 3. Render

Once the deployment files are in your connected repository, select New → Blueprint, branch main, file [render.yaml](render.yaml). Confirm both plans are Free before applying. Use the repository root for both builds so shared modules and the compatibility workspace are included. Docker sets the commands. Leave build and start overrides blank.

| Setting | API | Search |
| --- | --- | --- |
| Type | Web Service, Docker | Web Service, Docker |
| Region | Singapore | Singapore |
| Dockerfile | ./Dockerfile | ./deploy/search.Dockerfile |
| Context | . | . |
| Health check | /api/health | /healthz |
| Port | Render-provided PORT | Render-provided PORT |

Enter these API settings at Blueprint creation. If Render assigns suffixes, correct the names in the dashboard and redeploy. Update Google and Vercel as well.

| Variable | Value |
| --- | --- |
| CORS_ORIGIN | https://hirepilot.vercel.app |
| OAUTH_BASE_URL | https://hirepilot-api.onrender.com |
| SEARXNG_URL | https://hirepilot-search.onrender.com |
| MONGODB_URI | Atlas URI from step 2 |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | Web client credentials |
| GEMINI_API_KEY, GEMINI_MODEL | Server key and available structured-output model. The local example uses gemini-3.1-flash-lite |
| GROQ_API_KEY | Server key with access to the configured model |

The [Blueprint](https://render.com/docs/blueprint-spec) generates SESSION_SECRET and GMAIL_TOKEN_KEY on the API, SEARXNG_SECRET on search and SEARXNG_API_TOKEN in a shared environment group linked only to these two services. Keep these values stable across redeploys. Replacing the Gmail encryption key makes existing tokens unreadable. For manual setup generate four independent secrets by running the following command four times locally. Use the same search API token on both services.

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

The API uses NODE_ENV=production, TRUST_PROXY_HOPS=1 behind Render, COOKIE_SAME_SITE=none, GMAIL_TEST_MODE=true, GROQ_MODEL=openai/gpt-oss-20b and RESEARCH_CONCURRENCY, EXTRACTION_CONCURRENCY and RECRUITER_CONCURRENCY each set to 1. Test mode can still send to the signed-in account. Leave Gmail disconnected for deployment checks. SERPAPI_API_KEY is optional for fallback. The image sets PLAYWRIGHT_CHANNEL=chromium. Leave EXTRACTION_BROWSER_HOSTS empty on Free. Enabling browser extraction needs a tested sandbox and enough memory. Never disable the Chromium sandbox to get a launch to succeed.

## 4. Vercel

Import the same repository, production branch main, root directory **.** and Node.js **24.x**. [vercel.json](vercel.json) sets Vite, install command `cd client && npm ci --include=dev`, build command `cd client && npm run build` and output directory `client/dist`. Leave dashboard command and output overrides off. Clear the Root Directory field to use the repository root. Selecting `client` would resolve the commands under `client/client` and omit the root configuration. The production CSS build needs the Tailwind development dependencies. Redeploy without the previous build cache after changing these settings. No serverless function or SPA rewrite is needed for hash routing.

Set **VITE_API_URL=https://hirepilot-api.onrender.com** for Production only. The app appends /api itself. Rebuild after changing this variable. Never add private keys or MongoDB credentials to Vercel. Local development uses the Vite proxy and [client/.env.example](client/.env.example).

## 5. Check before using private data

1. Wake the search service by visiting /healthz. Anonymous /search must return 403. Verify API /api/health returns 200 with a connected database and anonymous POST /api/agents/run returns 401.
2. Sign in from the exact production URL. Check /api/auth/me in browser developer tools. Verify the API sets an HTTP-only, Secure, host-only cookie. Test a second account in another browser profile. It must not see the first account's uploads, drafts or sent history.
3. Use a nonpersonal PDF. Confirm progress arrives incrementally on the POST streams, cancellation works and no duplicate workflow starts. Do not send mail. Check Atlas usage as PDF attachments consume storage.
4. Inspect the API and search logs for errors without sharing cookies, query strings, credentials or résumé content.

## Free-tier limits

Render Free cannot receive private network traffic. The second endpoint is publicly reachable over HTTPS. Its gateway checks a server-only bearer token, exposes only JSON GET searches plus a health probe and rejects HTML and administrative routes. It is not a private network. Keep the original local Compose service bound to loopback. Do not deploy that unprotected image as a public web service.

[Render Free](https://render.com/docs/free) shares 750 instance hours per workspace each month. Two concurrently running services can use that in 375 hours. Both sleep after 15 idle minutes and may take about a minute to wake. Cold starts can exceed search timeouts. Free capacity, build minutes, outbound traffic limits, search engine restrictions and model quotas can interrupt research. No guarantee of sustained free operation. Use one API instance because workflow state and replay caches are process-local. Restarts can interrupt SSE or discard in-progress results. Sessions, saved résumés and persisted drafts rely on Atlas. Free local disk is ephemeral. A paid private search service and more memory are options if reliable continuous operation is required.

## Local verification and limits

- Vite built with the example HTTPS API origin. The production bundle contained that origin and no local port 5000 or 5173 endpoints. Both manifests passed the provider JSON schemas. Local Compose validation passed.
- Production-only npm start connected to a disposable MongoDB on an assigned port. Health returned 200, anonymous research returned 401 and the development-only route returned 404. Exact-origin CORS, the sign-in redirect and Secure, HttpOnly, SameSite=None cookie flags passed. An Express streaming check received progress, a 15-second comment heartbeat and the result separately.
- Both images built. The API container started as UID 1000 and listened on port 10000. Without database settings the container correctly returned health 503 and anonymous research 401. Chromium was installed but failed to initialize its sandbox under the local Docker policy. Keep optional JS rendering disabled until validated on a compatible host. Static extraction and JSON-LD do not need a browser.
- With a 512 MB container limit the search gateway returned health 200, anonymous search 403, authenticated HTML search 400 and authenticated JSON search 200. Some upstream engines failed to register, including Wikipedia and Ahmia. This checks access controls and response format, not coverage or load capacity.
- The first default regression run reported four failures. The unchanged rerun passed 52 tests with three live checks skipped. The initial cause was not isolated. Repeat the suite in CI. No hosted Google consent flow, Atlas connection, Gmail delivery or public deployment was performed.
