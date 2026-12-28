# Google sign-in and Gmail delivery

## Local configuration

Use localhost consistently. Open the app at http://localhost:5173. Vite proxies /api to localhost:5000. The browser returns directly to port 5000 after consent. Sessions are kept in MongoDB. Only the session ID is stored in the HTTP-only cookie.

1. Create or select a project in [Google Cloud Console](https://console.cloud.google.com/). In APIs & Services, open Library, select [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) and click Enable.
2. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview). Use Get started if prompted. In Branding, set the app name to HirePilot and enter the support and developer contact emails.
3. In Audience choose External and Testing for personal Gmail accounts. Under Test users add each Google account that will sign in and grant consent. Internal is for a single eligible Workspace organization.
4. In Data Access choose Add or remove scopes. Select openid, https://www.googleapis.com/auth/userinfo.email and https://www.googleapis.com/auth/gmail.send. Save. The app requests identity first and asks for sending permission separately. It does not request inbox access.
5. In Clients choose Create client, Web application. Name it HirePilot Local. Leave Authorized JavaScript origins empty for this server redirect flow. Register these exact Authorized redirect URIs without trailing slashes.

    - http://localhost:5000/api/auth/google/callback
    - http://localhost:5000/api/auth/gmail/callback

6. Copy the client ID and client secret into server/.env. Keep them out of client environment variables, source control, logs and screenshots. Keep your existing MongoDB, Gemini, Groq and search settings.

```dotenv
NODE_ENV=development
PORT=5000
CORS_ORIGIN=http://localhost:5173
OAUTH_BASE_URL=http://localhost:5000
MONGODB_URI=mongodb://127.0.0.1:27017/hirepilot
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
SESSION_SECRET=
GMAIL_TOKEN_KEY=
GMAIL_TEST_MODE=true
TRUST_PROXY_HOPS=0
```

SESSION_SECRET is a random session signing secret at least 32 characters long. GMAIL_TOKEN_KEY is a separate Base64-encoded 32-byte AES key. For a new install only, generate each locally in a private terminal and copy the result to its corresponding field. Keep existing values when restarting. Replacing the first signs users out. Losing the second requires reconnecting Gmail.

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

7. With MongoDB available, run npm ci and npm run dev in server, and npm ci and npm run dev in client in another terminal. Keep the configured SearXNG service running for research. Restart the server after changing the environment.
8. Sign in with Google. Connect Gmail opens a separate consent window. Use the same account and accept sending access. If consent expires or access is revoked, disconnect and reconnect. Disconnect removes local tokens and attempts revocation at Google. If revocation fails, use [Google Account connections](https://myaccount.google.com/connections).

## Safety and verification

GMAIL_TEST_MODE=true restricts recipients to the signed-in address. It still sends real mail if you confirm. Only GMAIL_TEST_MODE=false permits other recipients. For a dry run use the mocked test suite in server with node --test test/delivery.test.js. It uses temporary MongoDB and Chrome. No Google credentials are required by those tests.

Upload a resume after sign-in. Old unowned records stay inaccessible. Account-scoped research sessions are in process memory for 30 minutes, up to 25 sessions. Keep requests on the same process. Drafts and application receipts are stored in MongoDB. The original PDF must still match the approved attachment. Keep the portfolio URL in the body. Matched openings are eligible for manual delivery. Needs Review openings require an additional explicit confirmation of each listed uncertainty and qualify only when information is missing. Conflicts and portal-only vacancies remain blocked. Review manual or unconfirmed addresses before sharing a PDF. Editing or regenerating resets approval. Approval does not send anything.

Send Email opens a two-minute confirmation for a single saved revision. Cancel to leave it unsent. Confirm and send submits the approved message. Sent means Gmail accepted it and returned a message ID. It does not establish inbox delivery. The Sent Applications dialog shows the latest 100 application attempts. Failed means no dispatch or an explicit rejection. Correct the issue and confirm again. Delivery Uncertain includes interrupted attempts. Check Gmail Sent manually. The server blocks duplicate and uncertain submissions for the same account and job ID, including across resume uploads and self-only mode. There is no automatic retry of Gmail submissions.

## Deployment

Use HTTPS, set NODE_ENV=production, configure both origins and register the corresponding HTTPS callbacks. Keep client and API same-site, ideally behind the same origin using /api. Set TRUST_PROXY_HOPS=1 only behind one trusted reverse proxy that overwrites forwarded headers and prevents direct backend access. Keep the session secret and encryption key in a protected server secret store. Do not log callback query strings or draft bodies. Use separate Google clients for local development and production. Complete Google's publishing and verification requirements before opening Gmail access to the public.

Official references include [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), [consent configuration](https://developers.google.com/workspace/guides/configure-oauth-consent), [creating credentials](https://developers.google.com/workspace/guides/create-credentials), [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) and [sending MIME messages](https://developers.google.com/workspace/gmail/api/guides/sending).
