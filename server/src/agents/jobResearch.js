import { prioritize } from '../services/sourcePerformance.js'
import { setTimeout as sleep } from 'node:timers/promises'
import { env } from '../config/env.js'
import { searchSearxng } from '../services/searxngService.js'
import { candidate, urlIdentity } from '../tools/candidateUrls.js'
import { createScheduler } from '../tools/searchScheduler.js'
import { researchStats, searchCandidate } from '../state/research.js'

function recordEngines(stats, failures) {
  for (const { engine, reason } of failures) {
    const entry = stats.unavailableEngines.find(item => item.engine === engine && item.reason === reason)
    if (entry) entry.occurrences++
    else stats.unavailableEngines.push({ engine, reason, occurrences: 1 })
  }
}

export function createResearchAgent({ settings = env.research, search = searchSearxng, schedule = createScheduler(settings) } = {}) {
  const cooldown = new Map()
  const available = () => settings.engines.filter(name => (cooldown.get(name) || 0) <= Date.now())
  let cursor = 0
  async function execute(plan, queryIndex, stats, report, signal) {
    for (let attempt = 0; ; attempt++) {
      let status
      try {
        const page = await schedule(() => {
          signal?.throwIfAborted()
          const pool = available()
          if (!pool.length) return null
          // Rotate pairs to distribute requests instead of querying every engine each time.
          const engines = Array.from({ length: Math.min(2, pool.length) }, () => pool[cursor++ % pool.length])
          if (!attempt) stats.queriesExecuted++
          else stats.retries++
          stats.sourcesSearched = [...new Set([...stats.sourcesSearched, ...engines])]
          report('searching', queryIndex)
          return search(plan.query, { signal, timeoutMs: settings.timeoutMs, engines })
        })
        if (!page && !attempt) return []
        const { results, failures } = page || { results: [], failures: [] }
        recordEngines(stats, failures)
        for (const { engine, reason } of failures) {
          if (['blocked', 'rate limited', 'suspended'].includes(reason)) cooldown.set(engine, Date.now() + 300000)
        }
        if (page && (results.length || !failures.length)) {
          stats.successfulSearches++
          stats.resultsFetched += results.length
          report('collecting', queryIndex)
          return results
        }
        status = failures.some(f => f.reason === 'timeout') ? 504 : 424
      } catch (error) {
        signal?.throwIfAborted()
        status = error.statusCode || 500
      }
      if (attempt >= (stats.adaptive ? 0 : settings.retries) || ![502, 503, 504].includes(status)) {
        stats.failedSearches++
        stats.failedQueries.push({ queryIndex, status })
        return []
      }
      await sleep(Math.max(500, settings.delayMs) * 2 ** attempt, undefined, { signal })
    }
  }

  return async function research(state, { progress, signal } = {}) {
    const started = performance.now()
    const stats = state.researchStats ? structuredClone(state.researchStats) : {
      target: settings.target, rounds: 0, queriesGenerated: 0, queriesExecuted: 0,
      successfulSearches: 0, failedSearches: 0, retries: 0,
      resultsFetched: 0, irrelevantRemoved: 0, duplicatesRemoved: 0, overTarget: 0,
      uniqueUrls: 0, durationMs: 0, failedQueries: [], unavailableEngines: [],
    }
    stats.adaptive = !!state.adaptive
    if (stats.adaptive) stats.target = state.searchResults.length + env.adaptive.pages
    stats.sourcesSearched ??= []
    function report(step, queryIndex) {
      const { queriesExecuted, resultsFetched, uniqueUrls, duplicatesRemoved, sourcesSearched, failedSearches } = stats
      progress?.(step, { queryIndex, stats: { queriesExecuted, resultsFetched, uniqueUrls, duplicatesRemoved, sourcesSearched, failedSearches } })
    }
    const queue = state.searchQueries.map((plan, index) => ({ plan, index }))
      .slice(stats.queriesGenerated).sort((a, b) => a.plan.priority - b.plan.priority)
    stats.queriesGenerated = state.searchQueries.length
    stats.rounds++
    const results = [...state.searchResults]
    const seen = new Set(results.map(item => urlIdentity(item.url)))
    const sources = new Set(queue.map(({ plan }) => plan.targetSource))
    const roles = new Set(queue.map(({ plan }) => plan.jobRole))
    const groups = []

    // Merge each batch in priority order even if the slowest request finishes last.
    for (let i = 0; i < queue.length; i += settings.concurrency) {
      if (!available().length) break
      if (seen.size >= stats.target && !sources.size && !roles.size) break
      const batch = queue.slice(i, i + settings.concurrency)
      const pages = await Promise.all(batch.map(({ plan, index }) => execute(plan, index, stats, report, signal)))
      signal?.throwIfAborted()
      if (pages.some(page => page.length)) report('deduplicating')
      for (const [offset, page] of pages.entries()) {
        const { plan } = batch[offset]
        sources.delete(plan.targetSource)
        roles.delete(plan.jobRole)
        const group = []
        for (const raw of page) {
          const item = candidate(raw, plan)
          if (!item) { stats.irrelevantRemoved++; continue }
          const id = urlIdentity(item.url)
          if (seen.has(id)) { stats.duplicatesRemoved++; continue }
          seen.add(id)
          group.push(searchCandidate.parse(item))
        }
        if (group.length) groups.push(group)
      }
      stats.uniqueUrls = Math.min(stats.target, seen.size)
      report('batch')
      // Stop retrying a disconnected local service across every remaining query.
      if (!stats.successfulSearches && stats.failedQueries.every(item => [429, 503].includes(item.status))) break
    }
    const ranked = await prioritize(groups.flat())
    for (const item of ranked) {
      if (results.length >= stats.target) stats.overTarget++
      else results.push(item)
    }
    stats.uniqueUrls = results.length
    stats.durationMs += Math.round(performance.now() - started)
    stats.status = results.length >= stats.target ? 'target_reached' : stats.successfulSearches ? 'insufficient' : 'failed'
    const summary = researchStats.parse(stats)
    console.info('[JobResearch]', { executionId: state.executionId, ...summary })
    return { researchStats: summary, searchResults: results, canReplan: available().length > 0 }
  }
}
