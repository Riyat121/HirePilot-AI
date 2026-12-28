import { urlIdentity } from '../tools/candidateUrls.js'
import { canonical, employerDomain } from './contactEvidence.js'
import { statuses } from '../state/verification.js'

function keys(job) {
  const title=canonical(job.title)
  const company=canonical(job.company)
  const result=['url:'+urlIdentity(job.sourceUrl)+'|'+title+'|'+company]
  if (company && job.location) result.push(['role',company,title,canonical(job.location)].join('|'))
  if (job.applicationUrl) result.push('apply:'+urlIdentity(job.applicationUrl)+'|'+title+'|'+company)
  return result
}

function priority(row) {
  if (row.status==='portal_only') return 100
  if (!row.email) return 0
  return (row.status.startsWith('published_')?40:0) +
    (row.contactType==='direct_application'?20:0) + (employerDomain(row.companyName,row.sourceUrl)?10:0)
}

export function mergeDiscovery(state) {
  const {rows,stats}=state.emailBranch
  const jobs=state.verifiedJobs.map(job=>({...job,strategies:['jobFirst']}))
  const contacts=new Map(state.recruiterContacts.map(c=>[c.jobId,c]))
  const index=new Map()
  function register(job) {
    for (const k of keys(job)) if (!index.has(k)) index.set(k,job)
  }
  jobs.forEach(register)
  let duplicates=0
  const alternatives=new Map()
  for (const {job,contact} of rows) {
    let target=keys(job).map(k=>index.get(k)).find(Boolean)
    if (!target) {
      target={...job,strategies:['emailFirst']}
      jobs.push(target)
      register(target)
    } else {
      duplicates++
      if (!target.recruiterDecision?.eligible) continue
      if (!target.strategies.includes('emailFirst')) target.strategies.push('emailFirst')
    }
    const current=contacts.get(target.jobId)
    if (current?.status==='portal_only') continue
    const linked={...contact,jobId:target.jobId}
    const best=!current || priority(linked)>priority(current) ? linked : current
    const other=best===linked?current:linked
    if (other?.email && other.email.toLowerCase()!==best.email?.toLowerCase()) {
      alternatives.set(target.jobId+'|'+other.email.toLowerCase(),{...other,status:'needs_review',automaticSendingEligible:false})
    }
    contacts.set(target.jobId,best)
  }
  const counts=Object.fromEntries(statuses.map(s=>[s,jobs.filter(job=>job.verificationStatus===s).length]))
  const jobFirst={queries:state.researchStats?.queriesExecuted || 0,results:state.researchStats?.resultsFetched || 0,
    candidates:state.searchResults.length,pages:state.extractionStats?.pagesProcessed || 0,
    eligible:state.recruiterStats?.eligibleJobs || 0,published:state.recruiterStats?.jobsWithEmail || 0,
    review:state.recruiterStats?.needsReview || 0,durationMs:state.strategyStats.jobFirst.durationMs,
    groqTokens:(state.recruiterStats?.groqTokens || 0)+(state.planningTokens || 0)+(state.extractionStats?.groqTokens || 0)+(state.verificationStats?.groqTokens || 0),
    status:state.status}
  const recovered=state.status==='failed' && rows.length>0
  return {
    verifiedJobs:jobs.sort((a,b)=>b.matchScore-a.matchScore || (Date.parse(b.postedDate)||0)-(Date.parse(a.postedDate)||0)),
    recruiterContacts:[...contacts.values()],reviewContacts:[...alternatives.values()].filter(c=>contacts.get(c.jobId)?.email?.toLowerCase()!==c.email.toLowerCase()),
    verificationStats:state.verificationStats || rows.length ? {...(state.verificationStats ||
      {duplicates:0,durationMs:0,groqCalls:0,groqTokens:0,groqFailures:0}),total:jobs.length,processed:jobs.length,counts}:null,
    strategyStats:{jobFirst,emailFirst:stats,duplicates},
    ...(recovered && {status:'completed'}),
  }
}
