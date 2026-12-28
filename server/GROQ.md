# Groq in HirePilot

Install backend dependencies with `npm ci` inside server. Set GROQ_API_KEY in the ignored server/.env using your [Groq console key](https://console.groq.com/keys). GROQ_MODEL defaults to openai/gpt-oss-20b. Restart the backend after editing environment variables.

## Postman

Start the development server with `npm run dev`. Send a POST request to `http://localhost:5000/api/ai/test` with Body → raw → JSON and Content-Type application/json.

```json
{
  "format": "json",
  "systemPrompt": "You are a job search specialist.",
  "userPrompt": "Generate five different search queries for frontend developer jobs in India.",
  "temperature": 0.3,
  "maxTokens": 1024
}
```

Expect HTTP 200 with five distinct strings in output.queries, plus model, usage, attempts and responseTimeMs. Set format to text to receive a string in output. The test route is mounted only in development. Keep this unauthenticated development server private. Prompts go to Groq.

## Reusing the service

```js
import { z } from 'zod'
import { generateGroq } from './src/services/groqService.js'

const result = await generateGroq({
  systemPrompt: 'Suggest useful search terms.',
  userPrompt: 'Find frontend developer roles in India.',
  schema: z.strictObject({ terms: z.array(z.string()) }),
  temperature: 0.3,
  maxTokens: 1024,
})
```

Omit schema for plain text. Use a server-owned strict Zod object with required fields for structured responses. The selected model must support [strict JSON schema output](https://console.groq.com/docs/structured-outputs). The service validates the decoded response locally as well.

The service permits three attempts with a 15-second timeout each. Transient failures use exponential backoff and jitter. A Retry-After longer than five seconds returns control to the caller. HTTP 429 indicates rate limiting, 504 indicates timeout, 502 indicates rejected or incomplete output, and 503 indicates a configuration or availability problem. Usage is from the final completion. Elapsed time includes retries. Prompts, generated text, credentials and provider error bodies are excluded from service logs.

## Live test

From server in PowerShell run the following. The live test makes two requests.

```powershell
$env:LIVE_GROQ = '1'
node --test test/groq.test.js
Remove-Item Env:LIVE_GROQ
```
