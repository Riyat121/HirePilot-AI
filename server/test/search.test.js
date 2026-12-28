import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import app from '../testSupport/authenticatedApp.js'
import { env } from '../src/config/env.js'

async function endpoint(t) {
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  return query => fetch('http://127.0.0.1:' + server.address().port + '/api/search/test', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  })
}

test('search rejects invalid queries before contacting SearXNG', async t => {
  const search = await endpoint(t)
  for (const query of [null, '   ', 42, 'x'.repeat(501)]) {
    const response = await search(query)
    assert.equal(response.status, 400)
    assert.equal((await response.json()).success, false)
  }
})

test('live SearXNG HTML and normalized JSON results', { skip: process.env.LIVE_SEARCH !== '1' }, async t => {
  const search = await endpoint(t)
  const query = 'Frontend Developer fresher jobs India'
  const html = await fetch(new URL('/search?' + new URLSearchParams({ q: query, format: 'html' }), env.searxngUrl), {
    signal: AbortSignal.timeout(15000),
  })
  assert.equal(html.status, 200)
  assert.match(html.headers.get('content-type'), /text\/html/)
  assert.match(await html.text(), /<article\b/i)
  const response = await search(query)
  const data = await response.json()
  assert.equal(response.status, 200, data.message)
  assert.equal(data.count, data.results.length)
  assert.ok(data.count > 0)
  assert.ok(Array.isArray(data.failures))
  for (const item of data.results) {
    assert.ok(item.title && item.engine)
    assert.match(item.url, /^https?:\/\//)
    assert.equal(typeof item.description, 'string')
  }
  console.log('Live search results', data.count, 'engines', [...new Set(data.results.map(r => r.engine))])
})
