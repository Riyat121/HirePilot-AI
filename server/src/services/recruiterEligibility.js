import { createHash } from 'node:crypto'
import { canonical, employerDomain } from './contactEvidence.js'
import { matchesTitle } from './jobs/matching.js'

export function inspectJob(job, now = Date.now()) {
  const jobId = createHash('sha256').update(JSON.stringify([job.sourceUrl,job.title,job.company,job.location,job.applicationUrl])).digest('hex')
  const company = job.company?.trim()
  const validCompany = !!company && canonical(company).length >= 2 && company.length <= 90 &&
    !/^(n\/?a|unknown|unspecified|not (?:specified|disclosed)|anonymous|confidential(?: company)?|company|various|multiple companies|hiring company)$/i.test(company) &&
    !/https?:|@|[\n\r<>]/.test(company)
  const domain = validCompany && (employerDomain(company,job.companyWebsite,true) ||
    employerDomain(company,job.sourceUrl)) || null
  const date = job.deadline
  const expired = Date.parse(/^\d{4}-\d\d-\d\d$/.test(date) ? date+'T23:59:59.999Z' : date) < now
  const reasons = []
  if (!['matched','needs_review'].includes(job.verificationStatus)) reasons.push(job.verificationStatus)
  if (expired || ['closed','expired'].includes(job.availability)) reasons.push('vacancy closed or expired')
  if (!validCompany) reasons.push('employer unidentified')
  if (job.eligibilityStatus==='ineligible') reasons.push('mandatory conflict')
  if (job.verificationStatus==='needs_review') {
    const related = job.roleRelevance != null ? job.roleRelevance > 0 :
      job.scoreBreakdown?.role > 0 || (job.jobRole && matchesTitle(job.title,[job.jobRole]))
    if (!related || job.verificationReasons?.some(r=>/unrelated|duplicate vacancy|incompatible|training advertisement/i.test(r))) {
      reasons.push('insufficient evidence of role relevance')
    }
  }
  return { ...job,jobId,automaticSendingEligible:false,
    recruiterDecision:{eligible:!reasons.length,validCompany,domain,reasons} }
}

export function recruiterInput(jobs) {
  const verifiedJobs = jobs.map(job=>inspectJob(job))
  const eligible = verifiedJobs.filter(j=>j.recruiterDecision.eligible)
  const skipped = {}
  for (const job of verifiedJobs) {
    const reason = job.recruiterDecision.reasons[0]
    if (reason) skipped[reason]=(skipped[reason] || 0)+1
  }
  const count = status=>verifiedJobs.filter(j=>j.verificationStatus===status).length
  return {verifiedJobs,eligible,summary:{
    matchedJobs:count('matched'),reviewJobs:count('needs_review'),eligibleJobs:eligible.length,
    validCompanies:verifiedJobs.filter(j=>j.recruiterDecision.validCompany).length,
    identifiedDomains:verifiedJobs.filter(j=>j.recruiterDecision.domain).length,skipped,
  }}
}
