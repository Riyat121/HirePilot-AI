import { AsyncLocalStorage } from 'node:async_hooks'
import http from 'node:http'
import https from 'node:https'
import { Resolver } from 'node:dns/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import ipaddr from 'ipaddr.js'
import robotsParser from 'robots-parser'
import { getDomain } from 'tldts'
import { env } from '../../config/env.js'

export const webBudget = new AsyncLocalStorage()
const agent = 'HirePilot'
const limits = new Map()
const policies = new Map()

export class PageError extends Error {
  constructor(reason, blocked = false) {
    super(reason)
    this.blocked = blocked
  }
}

export function webUrl(value, base) {
  if (typeof value !== 'string' || !value.trim() || value.length > 2048) return null
  const url = URL.parse(value, base)
  if (!url || !['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password ||
    !getDomain(url.hostname) || /(?:^|\.)(local|internal|localhost|lan|home|invalid|test|example|onion)\.?$/i.test(url.hostname) ||
    /\/(?:login|signin|sign-in|authwall|captcha|logout)(?:[/?#]|$)/i.test(url.pathname + url.search)) return null
  return url
}

export function publicAddress(ip) {
  return ipaddr.IPv4.isValid(ip) && ipaddr.parse(ip).range() === 'unicast' &&
    !/^192\.0\.0\.|^168\.63\.129\.16$/.test(ip)
}

// Resolve once and pin the socket to a public IPv4 address. Retain Host and TLS SNI.
async function request(url, signal, kind) {
  const budget = webBudget.getStore()
  if (budget && budget.used >= budget.max) throw new PageError('request_budget')
  if (budget) budget.used++
  const dns = new Resolver({ timeout: 2000, tries: 1 })
  const cancel = () => dns.cancel()
  signal.throwIfAborted()
  signal.addEventListener('abort', cancel, { once: true })
  const ips = await dns.resolve4(url.hostname).finally(() => signal.removeEventListener('abort', cancel))
  if (!ips.length || !ips.every(publicAddress)) throw new PageError('unsafe_address', true)
  const transport = url.protocol === 'https:' ? https : http
  const res = await new Promise((resolve, reject) => {
    transport.get(url, {
      signal, agent: false, family: 4, autoSelectFamily: false,
      lookup: (_, options, callback) => callback(null, ips[0], 4),
      headers: { 'User-Agent': agent + '/1.0', 'Accept-Encoding': 'identity' },
    }, response => {
      response.on('error', () => {}) // async iteration handles interrupted bodies
      resolve(response)
    }).on('error', reject)
  })
  const { statusCode: status, headers } = res
  try {
    if (status !== 200) return { status, headers }
    const type = headers['content-type'] || ''
    if (kind === 'page' && !/^(text\/html|application\/xhtml\+xml)/i.test(type)) throw new PageError('unsupported_content')
    if (kind === 'api' && !/application\/json/i.test(type)) throw new PageError('unsupported_api')
    if (kind === 'script' && !/javascript|ecmascript/i.test(type)) throw new PageError('unsupported_script')
    const chunks = []
    let bytes = 0
    for await (const chunk of res) {
      bytes += chunk.length
      if (bytes > (kind === 'robots' ? 512000 : 2500000)) throw new PageError('too_large')
      chunks.push(chunk)
    }
    const body = Buffer.concat(chunks).toString('utf8')
    if (kind === 'robots' && (/<html|<!doctype/i.test(body) || (body.trim() && !/^\s*(?:#|user-agent:|sitemap:)/im.test(body)))) {
      throw new PageError('robots_unreadable', true)
    }
    return { status, headers, body }
  } finally { res.destroy() }
}

function remember(map, key, value) {
  if (map.size >= 500) map.delete(map.keys().next().value)
  map.set(key, value)
}

async function fetchOne(url, signal, kind) {
  const settings = env.extraction
  const domain = getDomain(url.hostname)
  let limit = limits.get(domain)
  if (!limit) {
    for (const [key, entry] of limits) {
      if (!entry.pending && entry.next < Date.now() && entry.until < Date.now()) limits.delete(key)
    }
    if (limits.size >= 1000) throw new PageError('busy')
    limit = { next: 0, until: 0, pending: 0, tail: Promise.resolve() }
    limits.set(domain, limit)
  }
  const previous = limit.tail
  let release
  limit.tail = new Promise(resolve => { release = resolve })
  limit.pending++
  await previous
  try {
    signal.throwIfAborted()
    if (limit.until > Date.now()) throw new PageError('rate_limit', true)
    await sleep(Math.max(0, limit.next - Date.now()), undefined, { signal })
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(settings.timeoutMs)])
    const result = await request(url, timeout, kind)
    if (result.status === 429 || result.headers['retry-after']) {
      const delay = result.headers['retry-after']
      limit.until = Math.max(Date.now() + 60000, Number(delay) * 1000 + Date.now() || Date.parse(delay) || 0)
      if (result.status !== 200) throw new PageError('rate_limit', true)
    }
    return result
  } finally {
    limit.next = Date.now() + Math.max(settings.delayMs, limit.delay || 0)
    limit.pending--
    release()
  }
}

async function allowed(url, signal) {
  let policy = policies.get(url.origin)
  if (!policy || policy.expires < Date.now()) {
    const robots = new URL('/robots.txt', url)
    const { status, body } = await fetchOne(robots, signal, 'robots')
    if (![200,404,410].includes(status)) throw new PageError('robots_' + status, true)
    policy = { rules: robotsParser(robots.href, body || ''), expires: Date.now() + 300000 }
    remember(policies, url.origin, policy)
  }
  if (!policy.rules.isAllowed(url.href, agent)) throw new PageError('robots_denied', true)
  const delay = (policy.rules.getCrawlDelay(agent) || 0) * 1000
  if (delay > 10000) throw new PageError('crawl_delay', true)
  const limit = limits.get(getDomain(url.hostname))
  if (!limit && delay) await sleep(delay,undefined,{signal})
  if (limit && delay > (limit.delay || 0)) {
    limit.delay = delay
    limit.next = Math.max(limit.next, Date.now() + delay)
  }
}

export async function readPublic(href, signal, kind = 'page') {
  let url = webUrl(href)
  for (let hop = 0; hop <= 4; hop++) {
    if (!url) throw new PageError('unsafe_url', true)
    await allowed(url, signal)
    let response
    for (let attempt = 0; ; attempt++) {
      try {
        response = await fetchOne(url, signal, kind)
        if (![502,503,504].includes(response.status) || attempt >= env.extraction.retries) break
      } catch (error) {
        if (signal.aborted || error instanceof PageError || attempt >= env.extraction.retries) throw error
      }
      await sleep(500 * 2 ** attempt, undefined, { signal })
    }
    const { status, headers, body } = response
    if ([301,302,303,307,308].includes(status)) {
      const next = webUrl(headers.location, url)
      if (!next || (url.protocol === 'https:' && next.protocol !== 'https:') ||
        (kind !== 'page' && next.origin !== url.origin)) throw new PageError('unsafe_redirect', true)
      url = next
      continue
    }
    if (status !== 200) throw new PageError('http_' + status, [401,403,407,451].includes(status))
    return { body, url: url.href, cacheable: !/no-store|private|no-cache/i.test(headers['cache-control'] || '') }
  }
  throw new PageError('redirect_limit', true)
}
