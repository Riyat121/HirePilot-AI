import { z } from 'zod'

export const statuses = ['matched','needs_review','rejected','expired','suspicious']
const count = z.number().int().nonnegative()
const evidence = z.record(z.string(), z.object({ method:z.string(), excerpt:z.string(), url:z.httpUrl().optional() }))
export const extractedJob = z.object({
  allowedCountries:z.array(z.string().length(2)).optional(),
  title:z.string().min(1), sourceUrl:z.httpUrl(), candidateUrl:z.httpUrl(), jobRole:z.string(),
  companyDomain:z.string().nullable().default(null), company:z.string().nullable(), companyWebsite:z.httpUrl().nullable(), location:z.string().nullable(),
  experience:z.string().nullable(), workMode:z.string().nullable(), salary:z.string().nullable(),
  requiredSkills:z.string().nullable(), description:z.string().nullable(), responsibilities:z.string().nullable(),
  employmentType:z.string().nullable(), postedDate:z.string().nullable(), deadline:z.string().nullable(),
  applicationUrl:z.httpUrl().nullable(), recruitmentEmail:z.string().nullable(),
  verified:z.literal(false), evidence,
})
export const verifiedJob = z.object({
  title:z.string(), sourceUrl:z.httpUrl(), verified:z.literal(false),
  matchScore:count.max(100), matchingSkills:z.array(z.string()), missingSkills:z.array(z.string()),
  eligibilityStatus:z.enum(['eligible','ineligible','unknown']),
  verificationStatus:z.enum(statuses), verificationReasons:z.array(z.string()).min(1),
  availability:z.enum(['unknown','closed','expired']),
  scoreBreakdown:z.record(z.string(),z.number().nullable()),
  sourceEvidence:evidence, verifiedAt:z.iso.datetime(),
}).passthrough()

export const verificationStats = z.object({
  total:count, processed:count, duplicates:count, durationMs:count,
  counts:z.strictObject(Object.fromEntries(statuses.map(key=>[key,count]))),
  groqCalls:count, groqTokens:count, groqFailures:count,
})
