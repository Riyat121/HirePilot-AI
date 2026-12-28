import mongoose from 'mongoose'
import { classify } from './extraction/parse.js'
import { matchesTitle } from './jobs/matching.js'

// Store only aggregate domain counters, never URLs, profiles or application contacts.
const Domain = mongoose.model('SourcePerformance', new mongoose.Schema({
  _id:String, attempts:Number, successes:Number, blocked:Number, failures:Number,
}, {timestamps:true}))

export function rankValue(item, previous) {
  const type = classify(item.url,item.title)
  const ats = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com)$/.test(item.sourceDomain)
  const careers = /^(careers?|jobs)\.|\/careers?\//i.test(item.url.replace(/^https?:\/\//,''))
  const posting = type === 'individual_job_posting' || ats && new URL(item.url).pathname.split('/').filter(Boolean).length >= 2
  let score = (posting ? 60 : type === 'job_listing_aggregator' ? -35 : 0) +
    (ats ? 40 : careers ? 28 : type === 'public_hiring_announcement' ? 18 : 0)
  if (matchesTitle(item.title,[item.jobRole])) score += 15
  if (/send (?:your )?(?:cv|resume)|apply (?:by email|at|via)|email (?:your )?resume/i.test(item.description)) score += 18
  if (/(^|\.)(linkedin\.com|indeed\.com|glassdoor\.co\.in|upwork\.com)$/.test(item.sourceDomain)) score -= 95
  if (previous) score += 70 * (previous.successes - previous.blocked - previous.failures) / (previous.attempts + 3)
  return score
}

export async function prioritize(items) {
  if (!items.length) return items
  const history = new Map()
  if (mongoose.connection.readyState === 1) {
    try {
      const rows = await Domain.find({_id:{$in:items.map(i=>i.sourceDomain)}}).maxTimeMS(1500).lean()
      for (const row of rows) history.set(row._id,row)
    } catch { console.warn('[Sources] History unavailable') }
  }
  const scored = items.map(item=>({item,score:rankValue(item,history.get(item.sourceDomain))}))
  // Diminishing returns keep a single domain from occupying the entire budget.
  const counts = new Map()
  scored.sort((a,b)=>b.score-a.score)
  for (const row of scored) {
    const domain = row.item.sourceDomain
    const count = counts.get(domain) || 0
    row.score -= count * 6
    counts.set(domain,count+1)
  }
  return scored.sort((a,b)=>b.score-a.score).map(row=>row.item)
}

export async function recordPerformance(pages) {
  if (mongoose.connection.readyState !== 1) return
  const updates = new Map()
  for (const page of pages) {
    if (page.cached || page.reason === 'budget_timeout') continue
    const domain = new URL(page.url).hostname
    const inc = updates.get(domain) || {attempts:0, successes:0, blocked:0, failures:0}
    inc.attempts++
    if (!page.reason) inc.successes++
    if (page.blocked) inc.blocked++
    if (page.failed) inc.failures++
    updates.set(domain,inc)
  }
  if (!updates.size) return
  try {
    await Domain.bulkWrite([...updates].map(([_id,$inc])=>({
      updateOne:{filter:{_id},update:{$inc},upsert:true},
    })),{ordered:false})
  } catch { console.warn('[Sources] Could not update domain history') }
}

export function diagnostics(pages, jobs) {
  const all = new Map()
  function row(url) {
    const domain = new URL(url).hostname
    if (!all.has(domain)) all.set(domain,{domain,pages:0,blocked:0,failed:0,extracted:0,matched:0,review:0,rejected:0,reasons:{}})
    return all.get(domain)
  }
  function add(r, reason) { r.reasons[reason]=(r.reasons[reason]||0)+1 }
  for (const page of pages) {
    const r = row(page.url)
    r.pages++
    if (page.failed) r.failed++
    if (page.blocked) r.blocked++
    if (page.reason) add(r,page.reason)
    if (page.api) add(r,page.api)
  }
  for (const job of jobs) {
    const r = row(job.sourceUrl)
    r.extracted++
    if (job.verificationStatus === 'matched') r.matched++
    else {
      if (job.verificationStatus === 'needs_review') r.review++
      else r.rejected++
      for (const reason of job.verificationReasons) add(r,reason.split(':')[0].slice(0,80))
    }
  }
  return [...all.values()].sort((a,b)=>b.pages-a.pages)
}
