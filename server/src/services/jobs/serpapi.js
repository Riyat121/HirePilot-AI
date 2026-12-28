import { createHash } from 'node:crypto'
import { env } from '../../config/env.js'
import JobSearchCache, { SearchUsage } from '../../models/JobSearchCache.js'

const pending = new Map()

function alternatives(items) {
  const values = [...new Set(items.map(s => s.trim().toLowerCase().replace(/\s+/g, ' ')))].sort()
  return values.length > 1 ? '(' + values.join(' OR ') + ')' : values[0]
}

export function googleQuery(prefs, location) {
  const place = location === 'Remote' ? 'India' : location
  const gl = place.endsWith('USA') ? 'us' : place.endsWith('UK') ? 'uk' : 'in'
  const modes = location === 'Remote' ? ['Remote'] : prefs.workModes
  const q = [
    prefs.experience === 'Any' ? '' : prefs.experience.toLowerCase(),
    alternatives(prefs.roles),
    modes.includes('Flexible') ? '' : alternatives(modes),
    'jobs in ' + place,
  ].filter(Boolean).join(' ')
  return { engine: 'google_jobs', gl, hl: 'en', location: place, q }
}

// Resolve relative labels once at fetch time so a cache hit never advances the date.
export function postingDate(label, now) {
  if (typeof label !== 'string') return null
  if (/^(today|just posted|just now)$/i.test(label)) return now
  if (/^yesterday$/i.test(label)) return new Date(now.getTime() - 86400000)
  const match = label.match(/^(\d+)\+?\s+(minute|hour|day|week|month)s? ago$/i)
  if (!match) return /^\d{4}-\d{2}-\d{2}/.test(label) && Number.isFinite(Date.parse(label)) ? new Date(label) : null
  const minutes = { minute: 1, hour: 60, day: 1440, week: 10080, month: 43200 }
  return new Date(now.getTime() - Number(match[1]) * minutes[match[2].toLowerCase()] * 60000)
}

function applicationUrl(job) {
  const links = (job.apply_options || []).map(option => option?.link)
  return [...links, job.share_link].find(value => {
    const url = URL.parse(value)
    return url && ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password
  })
}

function listing(job, now) {
  const details = job.detected_extensions || {}
  return {
    employmentType: details.schedule_type, title: job.title, company: job.company_name, location: job.location,
    description: job.description, salary: details.salary, url: applicationUrl(job),
    workMode: details.work_from_home === true ? 'Remote' : null,
    postedAt: postingDate(details.posted_at || job.extensions?.find(x => /ago$/i.test(x)), now),
  }
}

// Count attempts conservatively, including failed requests. Reserve atomically across workers.
async function reserveSearch() {
  const month = new Date().toISOString().slice(0, 7)
  await SearchUsage.updateOne({ _id: month }, { $setOnInsert: { requests: 0 } }, { upsert: true })
  const result = await SearchUsage.updateOne({ _id: month, requests: { $lt: env.serpLimit } }, { $inc: { requests: 1 } })
  if (!result.modifiedCount) throw new Error('Monthly search budget reached')
}

async function search(key, query) {
  const cached = await JobSearchCache.findOne({ _id: key, expiresAt: { $gt: new Date() } }).lean()
  if (cached) return { listings: cached.listings, cached: true }
  const listings = []
  const signal = AbortSignal.timeout(20000)
  let token
  for (let page = 0; page < env.serpPages; page++) {
    try {
      signal.throwIfAborted()
      await reserveSearch()
      const params = new URLSearchParams({ ...query, api_key: env.serpKey })
      if (token) params.set('next_page_token', token)
      const response = await fetch('https://serpapi.com/search.json?' + params, { signal })
      if (!response.ok) throw Object.assign(new Error('Provider HTTP error'), { status: response.status })
      const data = await response.json()
      if (data.search_information?.jobs_results_state === 'Fully empty' ||
          /hasn.t returned any results|no jobs found/i.test(data.error || '')) break
      if (data.error || data.search_metadata?.status === 'Error') throw new Error('SerpAPI search error')
      if (!Array.isArray(data.jobs_results)) throw new Error('Invalid feed')
      const now = new Date()
      for (const job of data.jobs_results) listings.push(listing(job, now))
      token = data.serpapi_pagination?.next_page_token
      if (!token) break
    } catch (error) {
      if (listings.length) return { listings, partialError: error }
      throw error
    }
  }
  const expiresAt = new Date(Date.now() + env.serpCacheHours * 3600000)
  await JobSearchCache.updateOne({ _id: key }, { $set: { listings, expiresAt } }, { upsert: true })
  return { listings, cached: false }
}

export function googleJobs(query) {
  const key = createHash('sha256').update(JSON.stringify([query, env.serpPages])).digest('hex')
  if (!pending.has(key)) pending.set(key, search(key, query).finally(() => pending.delete(key)))
  return pending.get(key)
}
