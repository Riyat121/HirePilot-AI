import { env } from '../config/env.js'
import { extractWebsites } from '../services/extraction/index.js'
import { webBudget } from '../services/extraction/access.js'
import { verifyJobs } from './jobVerification.js'
import { planningSlots } from '../tools/queryStrategies.js'
import { urlIdentity } from '../tools/candidateUrls.js'

const limits = env.adaptive

export function needsResearch(state) {
  const counts = state.verificationStats.counts
  return limits.queries > 0 && state.searchResults.length > 0 &&
    (counts.matched < limits.minMatches || counts.matched + counts.needs_review < limits.minRelevant)
}

export function followupQueries(state) {
  const preferences = state.jobPreferences
  const slots = planningSlots(preferences,new Date())
  const terms = [
    ['greenhouse','Greenhouse','site:job-boards.greenhouse.io "apply for this job"'],
    ['lever','Lever','site:jobs.lever.co "apply for this job"'],
    ['ashby','Ashby','site:jobs.ashbyhq.com "application"'],
    ['application_email','Public posts','"email your resume to" hiring'],
    ['careers','Company careers','inurl:careers inurl:job "apply now"'],
    ['application_email','Public posts','"share your resume at" hiring'],
  ]
  const existing = new Set(state.searchQueries.map(q=>q.query.toLowerCase()))
  const output = []
  for (let i=0; i<limits.queries; i++) {
    const slot = slots[i % slots.length]
    const [strategy,targetSource,focus] = terms[i % terms.length]
    const role = slot.jobRole
    const alias = role.replace(/developer$/i,'Engineer')
    const title = i >= terms.length ? '"'+role+'" responsibilities' : alias
    const query = [title,slot.constraints,focus].join(' ')
    if (existing.has(query.toLowerCase())) continue
    existing.add(query.toLowerCase())
    output.push({ jobRole:role, query, strategy, targetSource, priority:1, intent:'Recover individual openings and application instructions' })
  }
  return output
}

export async function supplement(state, research, {signal:parent, progress}) {
  const started = performance.now()
  const timer = AbortSignal.timeout(limits.budgetMs)
  const signal = parent ? AbortSignal.any([parent,timer]) : timer
  const budget = { used:0, max:limits.requests }
  const queries = followupQueries(state)
  const next = { adaptive:true, searchQueries:[...state.searchQueries,...queries] }
  progress?.('adaptive',{queries})
  let outcome = 'completed'
  try {
    const result = await research({...state,...next},{signal,progress})
    next.researchStats = result.researchStats
    next.searchResults = result.searchResults
    const visited = new Set(state.extractionStats.pages.map(page=>urlIdentity(page.url)))
    const fresh = result.searchResults.slice(state.searchResults.length).filter(item=>!visited.has(urlIdentity(item.url)))
    if (fresh.length) {
      const extra = await webBudget.run(budget,()=>extractWebsites(fresh,{signal:parent,deadline:timer,progress,previous:state}))
      const checked = await verifyJobs({...state,...next,...extra},{progress,signal:parent,modelSignal:signal})
      if (timer.aborted) outcome = 'time_budget'
      Object.assign(next,extra,checked)
    }
  } catch {
    parent?.throwIfAborted()
    outcome = timer.aborted ? 'time_budget' : 'failed'
  }
  next.adaptiveReport = { outcome, queries:queries.length, webRequests:budget.used,
    newJobs:(next.extractedJobs || state.extractedJobs).length - state.extractedJobs.length,
    durationMs:Math.round(performance.now()-started) }
  console.info('[Adaptive]',next.adaptiveReport)
  return next
}
