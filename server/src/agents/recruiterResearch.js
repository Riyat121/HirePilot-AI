import { recruiterInput } from '../services/recruiterEligibility.js'
import { env } from '../config/env.js'
import { contact, recruiterStats } from '../state/recruiter.js'
import { createRenderer } from '../services/extraction/render.js'
import { webBudget } from '../services/extraction/access.js'
import { assess, companyResearch } from '../services/recruiterSearch.js'
import { canonical, classifyEmail, domainOf, emailEvidence, employerDomain, mxStatus, portalInstruction } from '../services/contactEvidence.js'

const settings = env.recruiter

function directEvidence(job) {
  const source = job.evidence?.description?.url || job.sourceUrl
  const rows = emailEvidence(job.description,source)
  const published = job.evidence?.recruitmentEmail
  if (published && job.recruitmentEmail && (!job.description?.includes(job.recruitmentEmail) || rows.some(r=>r.email===job.recruitmentEmail))) {
    const email = job.recruitmentEmail
    const evidence = published.excerpt
    const type = classifyEmail(email,evidence)
    if (type !== 'irrelevant') {
      for (const item of emailEvidence(evidence, published.url || job.sourceUrl)) {
        if (item.email === email) rows.unshift(published.method==='json-ld' || published.method==='mailto' ? {...item,contactType:'direct_application'} : item)
      }
    }
  }
  return rows
}

function portal(job,pages) {
  const instruction = job.evidence?.portal?.excerpt || portalInstruction(job.description)
  if (instruction) return {sourceUrl:job.evidence?.portal ? job.sourceUrl : job.evidence?.description?.url || job.sourceUrl,evidence:instruction}
  const page = pages.find(p=>p.official && p.portal && (p.url===job.sourceUrl ||
    canonical(p.heading).includes(canonical(job.title)) || /all (?:applications|candidates|applicants|roles|positions)/i.test(p.portal)))
  return page && {sourceUrl:page.url,evidence:page.portal}
}

function candidates(job,company) {
  const rows = directEvidence(job).map(c=>({...c,rank:0,forRole:true,official:true}))
  for (const page of company.pages) {
    const forRole = page.url===job.sourceUrl || canonical(page.heading).includes(canonical(job.title))
    if (page.type==='individual_job_posting' && !forRole) continue
    if (!page.official && !forRole) continue
    for (const item of page.contacts) {
      if (item.contactType==='direct_application' && !forRole && !/general applications?|any (?:role|position)|open applications?|all (?:roles|positions)/i.test(item.evidence)) continue
      if (item.contactType==='general_contact' && !item.ambiguous && !page.official) continue
      rows.push({...item,rank:page.rank,official:page.official,forRole})
    }
  }
  const rating = c=> (c.sourceUrl===job.sourceUrl && c.contactType==='direct_application' && employerDomain(job.company,c.sourceUrl)?-10:0) + (c.contactType==='general_contact'?100:0) + c.rank*10 +
    (c.contactType==='direct_application'?0:c.contactType==='recruitment_team'?1:2)
  const unique = new Map()
  for (const c of rows.sort((a,b)=>rating(a)-rating(b))) {
    if (!unique.has(c.email.toLowerCase())) unique.set(c.email.toLowerCase(),c)
  }
  return [...unique.values()]
}

export async function resolveJob(job,company,ctx) {
  const result = { jobId:job.jobId,jobTitle:job.title,companyName:job.company,companyDomain:company.domain,
    email:null,contactType:null,sourceUrl:job.sourceUrl,evidence:null,status:'not_found',confidenceScore:0,
    validationStatus:'not_applicable',discoveredAt:new Date().toISOString() }
  const instruction = portal(job,company.pages)
  if (instruction) return contact.parse({...result,...instruction,status:'portal_only',confidenceScore:95})
  let review
  for (const c of candidates(job,company).slice(0,6)) {
    let contactType = c.contactType
    if (c.ambiguous && !ctx.signal.aborted) {
      const relevance = await assess(c,ctx)
      if (relevance==='irrelevant') continue
      if (relevance==='recruitment') contactType='recruitment_team'
    }
    const domain = c.email.split('@')[1].toLowerCase()
    const aligned = !!company.domain && company.domain===domainOf(domain)
    let validationStatus = 'dns_unknown'
    if (!ctx.signal.aborted) {
      if (!ctx.dns.has(domain)) ctx.dns.set(domain,mxStatus(domain,ctx.signal).catch(()=> 'dns_unknown'))
      validationStatus = await ctx.dns.get(domain)
      if (validationStatus==='dns_unknown') ctx.fail('dns')
    }
    const role = c.forRole && c.contactType==='direct_application'
    const specific = contactType !== 'hr_department' || /recruit|send (?:your )?(?:cv|resume)|job openings|employment inquiries/i.test(c.evidence)
    const trusted = specific && validationStatus==='mx_present' && c.official && aligned && !c.ambiguous && contactType!=='general_contact'
    const row = contact.parse({...result,email:c.email,sourceUrl:c.sourceUrl,evidence:c.evidence,contactType,validationStatus,
      status:trusted ? (role?'published_for_role':'published_for_recruitment') : 'needs_review',
      confidenceScore:trusted ? (role?95:85) : contactType==='general_contact'?25:50})
    if (trusted) return row
    review ??= row
  }
  return review || contact.parse(result)
}

export async function researchRecruiters(state,{signal:parent,progress,audit,refresh=false}={}) {
  const started = performance.now()
  const { verifiedJobs,eligible,summary } = recruiterInput(state.verifiedJobs)
  const groups = new Map()
  const byName = new Map()
  for (const job of eligible) {
    const name = canonical(job.company)
    const host = employerDomain(job.company,job.companyWebsite,true) || employerDomain(job.company,job.sourceUrl)
    if (!byName.has(name)) byName.set(name,new Set())
    if (host) byName.get(name).add(host)
  }
  for (const job of eligible) {
    const name = canonical(job.company)
    const domains = byName.get(name)
    const host = domains.size <= 1 ? '' : employerDomain(job.company,job.companyWebsite,true) || employerDomain(job.company,job.sourceUrl) || job.jobId
    const key = name ? name + '|' + host : job.jobId
    if (!groups.has(key)) groups.set(key,[])
    groups.get(key).push(job)
  }
  // Process employers with published role instructions before general web research.
  const hasPostingContact=jobs=>jobs.some(j=>j.recruitmentEmail && employerDomain(j.company,j.sourceUrl) &&
    directEvidence(j).some(c=>c.contactType==='direct_application'))
  const queue = [...groups.values()].sort((a,b)=>Number(hasPostingContact(b))-Number(hasPostingContact(a)))
  const recruiterContacts = []
  const renderer = createRenderer()
  const published = new Set()
  const stats = {...summary,budgetMs:settings.budgetMs,remainingMs:settings.budgetMs,deferredCompanies:0,companies:queue.length,activeCompanies:0,processed:0,
    cacheHits:0,publishedEmails:0,jobsWithEmail:0,needsReview:0,portalOnly:0,notFound:0,
    failedAttempts:0,failures:{},searches:0,pages:0,groqCalls:0,groqTokens:0,durationMs:0}
  function report() {
    stats.durationMs = Math.round(performance.now()-started)
    stats.remainingMs = Math.max(0,stats.budgetMs-stats.durationMs)
    progress?.('recruiting',{recruiter:structuredClone(stats)})
  }
  function fail(reason) {
    stats.failedAttempts++
    stats.failures[reason]=(stats.failures[reason]||0)+1
  }
  const deadline = AbortSignal.timeout(settings.budgetMs)
  const interrupted = []
  async function worker() {
    while (queue.length) {
      parent?.throwIfAborted()
      if (deadline.aborted) break
      const jobs = queue.shift()
      stats.activeCompanies++
      report()
      const signal = AbortSignal.any([deadline,AbortSignal.timeout(settings.companyMs),...(parent?[parent]:[])])
      const ctx = {stats,signal,renderer,fail,calls:0,dns:new Map(),refresh,audit,
        domainHint:jobs.flatMap(directEvidence).filter(c=>c.contactType==='direct_application')
          .map(c=>employerDomain(jobs[0].company,'https://'+c.email.split('@')[1])).find(Boolean),
        report:()=>report()}
      const companyName = jobs[0].company
      const known = jobs.map(j=>employerDomain(j.company,j.companyWebsite,true)||employerDomain(j.company,j.sourceUrl)).find(Boolean)
      let company = {domain:known || null,pages:[]}
      const unresolved = jobs.filter(j=>!portal(j,[]) && !directEvidence(j).some(c=>c.contactType==='direct_application' && known && domainOf(c.email.split('@')[1])===known))
      if (unresolved.length) {
        try {
          signal.throwIfAborted()
          company = await webBudget.run({used:0,max:settings.webRequests},()=>companyResearch(companyName,jobs,ctx))
        } catch {
          parent?.throwIfAborted()
          fail(signal.aborted?'timeout':'company')
        }
      }
      if (deadline.aborted) {
        interrupted.push(jobs)
        stats.activeCompanies--
        break
      }
      for (const job of jobs) {
        parent?.throwIfAborted()
        const row = await resolveJob(job,company,ctx)
        recruiterContacts.push(row)
        progress?.('opportunity',{preview:{strategy:'jobFirst',title:job.title,company:job.company,sourceUrl:job.sourceUrl,status:row.status}})
        if (row.status.startsWith('published_')) {
          published.add(row.email.toLowerCase())
          stats.publishedEmails=published.size
          stats.jobsWithEmail++
        } else if (row.status==='needs_review') stats.needsReview++
        else if (row.status==='portal_only') stats.portalOnly++
        else stats.notFound++
      }
      stats.activeCompanies--
      stats.processed++
      report()
    }
  }
  console.info('[RecruiterInput]',summary)
  report()
  try {
    const outcomes = await Promise.allSettled(Array.from({length:Math.min(queue.length,settings.concurrency)},worker))
    parent?.throwIfAborted()
    const failure = outcomes.find(o=>o.status==='rejected')
    if (failure) throw failure.reason
  } finally { await renderer.close() }
  queue.push(...interrupted)
  stats.deferredCompanies=queue.length
  for (const group of queue) for (const job of group) job.recruiterDecision.reasons.push('research budget exhausted')
  report()
  console.info('[RecruiterResearch]',stats)
  return {verifiedJobs,recruiterContacts,recruiterStats:recruiterStats.parse(stats)}
}
