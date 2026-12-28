import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawnSync } from 'node:child_process'
import app from '../testSupport/authenticatedApp.js'
import { env } from '../src/config/env.js'

async function endpoint(t) {
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  return body => fetch('http://127.0.0.1:' + server.address().port + '/api/ai/test', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  })
}

test('Groq test route is absent in production', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import app from './src/app.js'
    import { once } from 'node:events'
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/ai/test', { method: 'POST' })
    server.close()
    if (response.status !== 404) process.exitCode = 1
  `], { env: { ...process.env, NODE_ENV: 'production', CORS_ORIGIN:'https://app.example.org', OAUTH_BASE_URL:'https://api.example.org' }, timeout: 15000 })
  assert.equal(result.status, 0)
})

test('invalid Groq input is rejected without a model call', { skip: env.nodeEnv !== 'development' }, async t => {
  const post = await endpoint(t)
  for (const input of [{}, { prompt: ' ' }, { prompt: 'test', format: 'xml' }, { prompt: 'test', temperature: 3 }, { prompt: 'test', maxTokens: 0 }]) {
    const response = await post(input)
    assert.equal(response.status, 400)
  }
})

test('live Groq query generation in JSON and text', { skip: process.env.LIVE_GROQ !== '1' }, async t => {
  const post = await endpoint(t)
  for (const format of ['json', 'text']) {
    const response = await post({
      format, systemPrompt: 'You are a job search specialist.',
      userPrompt: 'Generate five different search queries for frontend developer jobs in India.',
      temperature: 0.3, maxTokens: 1024,
    })
    const data = await response.json()
    assert.equal(response.status, 200, data.message)
    assert.ok(data.usage.totalTokens > 0 && data.responseTimeMs > 0)
    assert.ok(!JSON.stringify(data).includes(env.groqKey))
    if (format === 'json') {
      assert.equal(new Set(data.output.queries.map(q => q.toLowerCase())).size, 5)
      assert.equal(data.output.queries.length, 5)
    } else {
      assert.equal(typeof data.output, 'string')
      assert.ok(data.output.trim())
    }
  }
})
