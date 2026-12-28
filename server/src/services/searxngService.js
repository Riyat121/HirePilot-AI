import { z } from 'zod'
import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'

const querySchema = z.string().trim().min(1).max(500)
const responseSchema = z.object({
  results: z.array(z.unknown()),
  unresponsive_engines: z.array(z.array(z.unknown())).default([]),
})

function normalize(item) {
  if (!item || typeof item.title !== 'string' || !item.title.trim()) return null
  const url = typeof item.url === 'string' && URL.parse(item.url)
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
  const engine = item.engine || item.engines?.[0]
  const published = item.publishedDate ?? item.published_date
  return {
    title: item.title.trim(),
    url: url.href,
    description: typeof item.content === 'string' ? item.content.trim() : '',
    engine: typeof engine === 'string' ? engine : 'Unknown',
    publishedDate: typeof published === 'string' && Number.isFinite(Date.parse(published))
      ? new Date(published).toISOString() : null,
  }
}

function diagnostic([name, message]) {
  const engine = typeof name === 'string' && /^[\w .-]{1,60}$/.test(name) ? name : 'Unknown'
  const reason = typeof message === 'string' ? message : ''
  const category = /timeout|timed out/i.test(reason) ? 'timeout'
    : /captcha|blocked|denied|forbidden/i.test(reason) ? 'blocked'
    : /rate|too many/i.test(reason) ? 'rate limited'
    : /suspend/i.test(reason) ? 'suspended' : 'engine error'
  return { engine, reason: category }
}

export async function searchSearxng(input, { timeoutMs = 12000, engines, signal: parent } = {}) {
  const query = querySchema.safeParse(input)
  if (!query.success) throw new AppError('Enter a search query of 1 to 500 characters.', 400)
  const url = URL.parse(env.searxngUrl)
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new AppError('Invalid SEARXNG_URL configuration.', 503)
  }
  const token = process.env.SEARXNG_API_TOKEN?.trim()
  const headers = { Accept: 'application/json' }
  if (token) {
    if (url.protocol !== 'https:' || token.length < 32) throw new AppError('Invalid protected search configuration.', 503)
    headers.Authorization = 'Bearer ' + token
  }
  url.pathname = url.pathname.replace(/\/+$/, '') + '/search'
  url.search = new URLSearchParams({ q: query.data, format: 'json' })
  if (engines?.length) url.searchParams.set('engines', engines.join(','))
  else url.searchParams.set('categories', 'general')
  const timeout = AbortSignal.timeout(timeoutMs)
  const signal = parent ? AbortSignal.any([parent, timeout]) : timeout
  let payload
  try {
    const response = await fetch(url, { signal, redirect: 'error', headers })
    if (!response.ok) {
      console.warn('[SearXNG] HTTP', response.status)
      if (response.status === 429) throw new AppError('SearXNG rate limit reached. Try again later.', 429)
      if (response.status === 403) throw new AppError('SearXNG refused the request. Check JSON format settings.', 502)
      throw new AppError('SearXNG search failed.', 502)
    }
    payload = responseSchema.parse(await response.json())
  } catch (error) {
    parent?.throwIfAborted()
    if (error instanceof AppError) throw error
    console.warn('[SearXNG] Request failed', error.cause?.code || error.name)
    if (signal.aborted) throw new AppError('SearXNG search timed out.', 504)
    if (error instanceof SyntaxError || error instanceof z.ZodError) {
      throw new AppError('SearXNG returned an invalid response.', 502)
    }
    throw new AppError('Cannot reach SearXNG. Check Docker and SEARXNG_URL.', 503)
  }
  const results = payload.results.map(normalize).filter(Boolean)
  const failures = payload.unresponsive_engines.map(diagnostic)
  console.info('[SearXNG]', { results: results.length, skipped: payload.results.length - results.length, failures })
  if (payload.results.length && !results.length) throw new AppError('SearXNG returned no usable links.', 502)
  return { results, failures }
}
