import { z } from 'zod'

export const contactTypes = ['direct_application','recruitment_team','hr_department','general_contact','irrelevant']
export const contact = z.strictObject({
  jobId:z.string(), jobTitle:z.string(), companyName:z.string().nullable(), companyDomain:z.string().nullable(),
  email:z.email().nullable(), contactType:z.enum(contactTypes).nullable(),
  status:z.enum(['published_for_role','published_for_recruitment','needs_review','portal_only','not_found']),
  sourceUrl:z.httpUrl(), evidence:z.string().nullable(), confidenceScore:z.number().int().min(0).max(100),
  validationStatus:z.enum(['mx_present','no_mx','null_mx','dns_unknown','not_applicable']),
  discoveredAt:z.iso.datetime(), automaticSendingEligible:z.literal(false).default(false),
}).refine(row=>!row.email || row.evidence?.toLowerCase().includes(row.email.toLowerCase()))

const count = z.number().int().nonnegative()
export const recruiterStats = z.strictObject({
  budgetMs:count, remainingMs:count, deferredCompanies:count,
  reviewJobs:count,eligibleJobs:count,validCompanies:count,identifiedDomains:count,skipped:z.record(z.string(),count),
  matchedJobs:count, companies:count, activeCompanies:count, processed:count, cacheHits:count,
  publishedEmails:count, jobsWithEmail:count, needsReview:count, portalOnly:count, notFound:count,
  failedAttempts:count, failures:z.record(z.string(),count), searches:count, pages:count,
  groqCalls:count, groqTokens:count, durationMs:count,
})
