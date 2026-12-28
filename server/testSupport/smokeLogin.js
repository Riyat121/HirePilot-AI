import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { mock } from 'node:test'
import { OAuth2Client } from 'google-auth-library'
import { env } from '../src/config/env.js'

// Standalone smoke processes only. The actual app, guards, OAuth callback,
// signature verification, session store and cookie jar are used end to end.
export async function smokeLogin(request, origin) {
  assert.equal(new URL(origin).hostname, '127.0.0.1')
  assert.equal(env.nodeEnv, 'development', 'Run smoke checks in development mode')
  env.corsOrigin = origin
  env.oauthOrigin = origin
  const random = () => randomBytes(32).toString('base64url')
  Object.assign(process.env, {
    GOOGLE_CLIENT_ID: random(), GOOGLE_CLIENT_SECRET: random(), SESSION_SECRET: random(),
    GMAIL_TOKEN_KEY: randomBytes(32).toString('base64'), GMAIL_TEST_MODE: 'true', OAUTH_BASE_URL: origin,
  })
  const api = origin + '/api'
  const headers = { Origin: origin, 'X-HirePilot': '1' }
  const probe = () => request.post(api + '/agents/run', { headers, data: {} })
  assert.equal((await probe()).status(), 401)
  const login = await request.get(api + '/auth/google', { maxRedirects: 0 })
  assert.equal(login.status(), 302)
  const params = new URL(login.headers().location).searchParams
  const callback = params.get('redirect_uri')
  assert.equal(callback, api + '/auth/google/callback')
  assert.ok(params.get('nonce') && params.get('state'))
  assert.equal((await request.get(callback + '?state=invalid', {maxRedirects:0})).status(), 403)

  // Replace only Google's token exchange and certificate download. Issue a
  // short-lived token signed by an ephemeral issuer key for this one login.
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength:2048 })
  const encode = object => Buffer.from(JSON.stringify(object)).toString('base64url')
  const now = Math.floor(Date.now()/1000)
  const email = 'smoke@example.org'
  const data = encode({ alg:'RS256', kid:'smoke' }) + '.' + encode({
    iss:'https://accounts.google.com', sub:random(), email, email_verified:true,
    aud:params.get('client_id'), nonce:params.get('nonce'), iat:now, exp:now+120,
  })
  const code = random()
  const exchange = mock.method(OAuth2Client.prototype, 'getToken', async options => {
    assert.equal(options.code, code)
    assert.equal(createHash('sha256').update(options.codeVerifier).digest('base64url'), params.get('code_challenge'))
    const signature = sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url')
    return {tokens:{id_token:data + '.' + signature}}
  })
  const certs = mock.method(OAuth2Client.prototype, 'getFederatedSignonCertsAsync', async () => ({
    certs:{smoke:publicKey.export({format:'pem',type:'spki'})},
  }))
  try {
    const response = await request.get(callback, { maxRedirects:0, params:{code,state:params.get('state')} })
    assert.equal(response.status(),302)
    assert.equal(response.headers().location, origin + '/')
  } finally {
    exchange.mock.restore()
    certs.mock.restore()
  }
  const me = await (await request.get(api+'/auth/me')).json()
  assert.equal(me.user?.email,email)
  assert.equal(me.connected,false)
  assert.equal((await request.post(api+'/agents/run',{data:{}})).status(),403)
  assert.equal((await probe()).status(),400)
  console.log('OAuth callback, signed identity, Mongo session and CSRF checks passed')
  return headers
}
