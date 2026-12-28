# HirePilot local search

Use Docker Desktop in Linux container mode. For a new Windows installation follow the [Docker Desktop Windows installer guide](https://docs.docker.com/desktop/setup/install/windows-install/), enable the WSL 2 backend, and complete any required reboot. Start Docker Desktop and wait for the engine to report running.

## Start and verify

From the project root in PowerShell run

```powershell
docker desktop start
node searxng/init.mjs
docker compose config --quiet
docker compose up -d
docker compose ps
Invoke-RestMethod http://127.0.0.1:8080/healthz
```

The initialization command creates a random secret only if searxng/.env does not exist. Keep that file and server/.env private. Avoid sharing the output of docker compose config without --quiet because it can include secrets. The container binds only to IPv4 loopback. Searches go to external engines, so use public search terms and keep private resume details out of queries.

Open [SearXNG](http://127.0.0.1:8080/) for HTML search. Check JSON directly with

```powershell
Invoke-RestMethod 'http://127.0.0.1:8080/search?q=Frontend+Developer+fresher+jobs+India&format=json' | Select-Object -ExpandProperty results | Select-Object -First 3 title,url,engine
```

Set SEARXNG_URL=http://127.0.0.1:8080 in server/.env. Start the existing backend from server with npm run dev. On a new checkout run npm ci there first.

## Postman

1. Create a POST request to http://localhost:5000/api/search/test.
2. Choose Body, raw, JSON. Postman should set Content-Type to application/json.
3. Send the following body.

```json
{"query":"Frontend Developer fresher jobs India"}
```

A successful response includes success, count, results and failures. Each result has title, url, description and engine. These are web search results, which may include job boards and search pages. They do not populate the jobs collection. Partial engine failures appear in failures and in the backend terminal. Blank queries and queries over 500 characters return 400. A rate limit returns 429. A failed search with no usable results returns 502. An unreachable service returns 503. The 12-second backend timeout returns 504.

## Tests and shutdown

From server, run the real search tests in PowerShell.

```powershell
$env:LIVE_SEARCH = '1'
node --test test/search.test.js
Remove-Item Env:LIVE_SEARCH
```

From the project root use docker compose logs --tail 50 searxng to diagnose startup. After settings changes run docker compose restart searxng. After changing the secret run docker compose up -d --force-recreate searxng. Use docker compose down to stop and remove the container while retaining the named cache volume.
