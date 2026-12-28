import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'
import Job from '../models/Job.js'
import { boards } from './jobs/feed.js'
import { greenhouse } from './jobs/greenhouse.js'
import { lever } from './jobs/lever.js'
import { ashby } from './jobs/ashby.js'
import { googleJobs, googleQuery } from './jobs/serpapi.js'
import { matchJob, rankJobs } from './jobs/matching.js'

const stages = ['invalid', 'inactive', 'title', 'location', 'mode', 'experience', 'employment', 'duplicate']

function counts() {
  return Object.fromEntries(['fetched', ...stages, 'unverified', 'confirmed'].map(key => [key, 0]))
}

function logFunnel(name, stats) {
  let remaining = stats.fetched
  const transitions = stages.map(stage => {
    const before = remaining
    remaining -= stats[stage]
    return stage + ' ' + before + '->' + remaining + ' (-' + stats[stage] + ')'
  })
  console.info('[Jobs]', name, transitions.join(' | '), 'confirmed', stats.confirmed, 'unverified', stats.unverified)
}

function failure(error) {
  if (error.status) return 'HTTP ' + error.status
  if (error.name === 'TimeoutError') return 'timeout'
  if (error.name === 'SyntaxError') return 'invalid JSON'
  if (error.cause?.code) return error.cause.code
  if (['Invalid feed', 'Repeated page', 'Page limit reached', 'Monthly search budget reached', 'SerpAPI search error'].includes(error.message)) return error.message
  return 'provider or adapter error (' + error.name + ')'
}

export async function discoverJobs(prefs) {
  const tasks = [
    ...boards('Greenhouse', env.greenhouse, greenhouse),
    ...boards('Lever', env.lever, lever),
    ...boards('Ashby', env.ashby, ashby),
  ]
  const disabled = ['Greenhouse', 'Lever', 'Ashby'].filter(name => !tasks.some(task => task.source === name))
  if (env.serpKey) {
    const queries = prefs.locations.map(place => googleQuery(prefs, place))
    const unique = new Map(queries.map(query => [JSON.stringify(query), query]))
    tasks.unshift(...[...unique.values()].map((query, i) => ({
      source: 'SerpAPI', board: 'google_jobs-' + (i + 1), run: () => googleJobs(query),
    })))
  } else {
    disabled.push('SerpAPI')
    console.info('[Jobs] SerpAPI missing SERPAPI_API_KEY')
  }
  if (disabled.length) console.info('[Jobs] Not configured', disabled.join(', '))
  if (!tasks.length) throw new AppError('No job providers configured. Configure at least one board or SerpAPI.', 503)

  const responses = await Promise.allSettled(tasks.map(task => task.run()))
  const now = new Date()
  const failed = new Set()
  const matches = []
  const diagnostics = {}
  const owners = new Map()
  const boardsWithCounts = []
  responses.forEach((result, i) => {
    const { source, board } = tasks[i]
    const provider = diagnostics[source] ??= { ...counts(), succeeded: 0, failed: 0, partial: 0 }
    if (result.status === 'rejected') {
      provider.failed++
      failed.add(source)
      console.warn('[Jobs] Failed', source, board, failure(result.reason))
      return
    }
    const { listings, partialError } = Array.isArray(result.value) ? { listings: result.value } : result.value
    if (partialError) {
      failed.add(source)
      console.warn('[Jobs] Partial feed', source, board, failure(partialError))
      provider.partial++
    }
    if (source === 'SerpAPI') {
      provider.cacheHits = (provider.cacheHits || 0) + Number(!!result.value.cached)
      console.info('[Jobs] SerpAPI', board, result.value.cached ? 'cache hit' : 'live request')
    }
    provider.succeeded++
    const stats = counts()
    stats.fetched = listings.length
    boardsWithCounts.push({ source, board, stats })
    const reject = stage => { stats[stage]++ }
    for (const raw of listings) {
      try {
        const job = matchJob(raw, source, prefs, now, reject)
        if (job) {
          matches.push(job)
          owners.set(job, stats)
        }
      } catch (error) {
        stats.invalid++
        if (stats.invalid === 1) console.warn('[Jobs] Malformed listing', source, board, failure(error))
      }
    }
  })

  const jobs = rankJobs(matches, now)
  const retained = new Set(jobs)
  for (const job of matches) {
    const stage = !retained.has(job) ? 'duplicate' : job.missing.length ? 'unverified' : 'confirmed'
    owners.get(job)[stage]++
  }
  for (const { source, board, stats } of boardsWithCounts) {
    logFunnel(source + '/' + board, stats)
    for (const field of Object.keys(stats)) diagnostics[source][field] += stats[field]
  }
  for (const [source, stats] of Object.entries(diagnostics)) logFunnel(source, stats)
  if (!boardsWithCounts.length) throw new AppError('All configured job feeds failed. Please retry in a moment.', 503)
  const retention = new Date(now.getTime() + 86400000)
  if (jobs.length) {
    try {
      await Job.bulkWrite(jobs.map(job => ({
        updateOne: {
          filter: { url: job.url }, upsert: true,
          update: { $set: { ...job, purgeAt: job.expiresAt && job.expiresAt < retention ? job.expiresAt : retention } },
        },
      })), { ordered: false })
    } catch {
      throw new AppError('Could not save discovered jobs. Please retry.', 503)
    }
  }
  return { jobs, unavailable: [...failed], disabled, diagnostics }
}
