import { recover } from './official.js'
import { recordPerformance } from '../sourcePerformance.js'
import { extractedJob } from '../../state/verification.js'
import { env } from '../../config/env.js'
import { normalizeUrl, urlIdentity } from '../../tools/candidateUrls.js'
import { readPublic, PageError, webUrl } from './access.js'
import { classify, parsePage } from './parse.js'
import { createRenderer } from './render.js'
import { interpret } from './interpret.js'

const cache = new Map()
const settings = env.extraction

function relevant(text, role) {
  const normalize = value => value.toLowerCase().replace(/front[ -]end/g,'frontend').replace(/back[ -]end/g,'backend')
  const tokens = normalize(role).split(/\W+/).filter(word => word && !/^(senior|junior|lead|entry|level)$/.test(word))
  const focus = tokens.filter(t => !/^(developer|engineer|specialist|manager)$/.test(t))
  const value = normalize(text)
  return (focus.length ? focus : tokens).some(t => value.includes(t))
}

function reason(error) {
  if (error instanceof PageError) return error.message
  if (/TIMEOUT|TIMEDOUT/.test(error.code) || ['AbortError','TimeoutError'].includes(error.name)) return 'timeout'
  if (['ENOTFOUND','ENODATA','ESERVFAIL'].includes(error.code)) return 'dns'
  if (/CERT|SSL|TLS/.test(error.code)) return 'tls'
  return error.code ? 'network' : 'parse_error'
}

async function extract(item, renderer, stats, signal, record) {
  const key = item.url
  const hit = cache.get(key)
  if (hit?.expires > Date.now()) {
    record.cached = true
    stats.cacheHits++
    return hit.page
  }
  const response = await readPublic(item.url,signal)
  let page = parsePage(response.body,response.url)
  if (page.dynamic && settings.browserHosts.includes(new URL(response.url).hostname)) {
    try {
      const html = await renderer.render(response,signal)
      page = parsePage(html,response.url,true)
    } catch (error) {
      signal.throwIfAborted()
      if (error instanceof PageError) throw error
      throw new PageError('render_failed')
    }
  }
  await recover(page,response.url,signal,record)
  await interpret(page,stats,signal)
  page.jobs = page.jobs.filter(job => job.title && (job.description || job.company || job.responsibilities ||
    job.applicationUrl || job.recruitmentEmail || job.evidence.title.method === 'json-ld')).slice(0,15)
  if (!page.jobs.length && !page.links.length && page.dynamic) throw new PageError('dynamic_content')
  delete page.text
  page.links = page.links.slice(0,300)
  if (response.cacheable && page.jobs.length <= 5) {
    if (cache.size >= 150) cache.delete(cache.keys().next().value)
    cache.set(key,{ page, expires: Date.now() + 300000 })
  }
  return page
}

export async function extractWebsites(searchResults, { signal: parent, progress, previous, deadline } = {}) {
  const started = performance.now()
  const timeout = deadline ?? AbortSignal.timeout(settings.budgetMs)
  const signal = parent ? AbortSignal.any([parent,timeout]) : timeout
  const stats = previous ? structuredClone(previous.extractionStats) : { pagesProcessed:0, jobsExtracted:0, pagesBlocked:0, failures:0, recruitmentEmails:0,
    pagesWithJobs:0, cacheHits:0, groqCalls:0, groqTokens:0, groqFailures:0, reasons:{}, pages:[], durationMs:0 }
  const startPage = stats.pages.length
  const extractedJobs = [...(previous?.extractedJobs || [])]
  const emails = new Set(extractedJobs.map(j=>j.recruitmentEmail?.toLowerCase()).filter(Boolean))
  const identity = job => [urlIdentity(job.sourceUrl),job.title,job.company,job.location,job.applicationUrl].join('|')
  const jobs = new Set(extractedJobs.map(identity))
  const seen = new Set(stats.pages.map(p=>urlIdentity(p.url)))
  const initialSeen = seen.size
  const maxPages = previous ? seen.size + env.adaptive.pages : settings.maxPages
  const renderer = createRenderer()
  function enqueue(list, url, jobRole, rootUrl) {
    const normalized = normalizeUrl(url)
    if (!normalized || seen.size >= maxPages || seen.has(urlIdentity(normalized))) return false
    seen.add(urlIdentity(normalized))
    list.push({ url, jobRole, rootUrl })
    return true
  }
  const denied = new Map()
  let queue = []
  for (const item of searchResults) enqueue(queue,item.url,item.jobRole,item.url)

  function report() {
    const { pagesProcessed,jobsExtracted,pagesBlocked,failures,recruitmentEmails } = stats
    progress?.('extracting',{ extraction: { pagesProcessed,jobsExtracted,pagesBlocked,failures,recruitmentEmails,queued:seen.size } })
  }

  report()
  try {
    for (let depth = 0; depth <= settings.depth && queue.length && !signal.aborted; depth++) {
      const next = []
      async function worker() {
        while (queue.length && !signal.aborted) {
          const item = queue.shift()
          const host = new URL(item.url).hostname
          if ((denied.get(host) || 0) >= 2) {
            stats.deferred = (stats.deferred || 0) + 1
            continue
          }
          const record = { url:item.url, type:classify(item.url), depth, reason:null }
          try {
            const page = await extract(item,renderer,stats,signal,record)
            record.type = page.type
            const aggregate = ['job_listing_aggregator','company_careers_page'].includes(page.type)
            const matches = page.jobs.filter(job => !aggregate || relevant(job.title,item.jobRole))
            for (const job of matches) {
              const key = identity(job)
              if (jobs.has(key)) continue
              const parsed = extractedJob.safeParse({ ...job, jobRole:item.jobRole, candidateUrl:item.rootUrl })
              if (!parsed.success) throw new PageError('invalid_fields')
              jobs.add(key)
              extractedJobs.push(parsed.data)
              if (job.recruitmentEmail) emails.add(job.recruitmentEmail.toLowerCase())
            }
            stats.jobsExtracted = extractedJobs.length
            stats.recruitmentEmails = emails.size
            if (matches.length) stats.pagesWithJobs++
            if (aggregate && depth < settings.depth) {
              let added = 0
              for (const link of page.links) {
                if (added >= settings.links || seen.size >= maxPages) break
                if (webUrl(link.url) && relevant(link.label + ' ' + link.url,item.jobRole) &&
                  enqueue(next,link.url,item.jobRole,item.rootUrl)) added++
              }
            }
            if (!matches.length) {
              record.reason = aggregate ? 'listing_page' : page.type === 'irrelevant_page' ? 'irrelevant' : 'insufficient_evidence'
              if (record.reason === 'insufficient_evidence') { record.failed=true; stats.failures++ }
            }
          } catch (error) {
            parent?.throwIfAborted()
            record.reason = timeout.aborted ? 'budget_timeout' : reason(error)
            if (error.blocked) { denied.set(host,(denied.get(host)||0)+1); record.blocked=true; stats.pagesBlocked++ }
            else { record.failed=true; stats.failures++ }
          }
          if (record.reason) stats.reasons[record.reason] = (stats.reasons[record.reason] || 0) + 1
          stats.pages.push(record)
          stats.pagesProcessed++
          report()
        }
      }
      await Promise.allSettled(Array.from({ length:settings.concurrency },worker)).then(outcomes => {
        const failure = outcomes.find(outcome => outcome.status === 'rejected')
        if (failure) throw failure.reason
      })
      queue = next
    }
    parent?.throwIfAborted()
  } finally { await renderer.close() }
  await recordPerformance(stats.pages.slice(startPage))
  stats.durationMs += Math.round(performance.now() - started)
  stats.skipped = (stats.skipped || 0) + seen.size - initialSeen - (stats.pagesProcessed - startPage) + searchResults.filter(r => !seen.has(urlIdentity(r.url))).length
  const { pages, ...summary } = stats
  console.info('[Extraction]',summary)
  return { extractedJobs, extractionStats: stats }
}
