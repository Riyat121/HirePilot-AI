import { contact, recruiterStats } from './recruiter.js'
import { extractedJob, verifiedJob, verificationStats } from './verification.js'
import { StateSchema } from '@langchain/langgraph'
import { z } from 'zod'
import { choices, jobSelections } from '../models/Resume.js'
import { profileSchema } from '../services/resumeProfile.js'
import { plannedQuery, planningStatus } from './queryPlan.js'
import { researchStats, searchCandidate } from './research.js'

export const workflowInput = z.strictObject({
  resumeId: z.string().regex(/^[a-f0-9]{24}$/i),
})

export const resumeAnalysis = profileSchema.refine(profile =>
  Object.values(profile).some(value => Array.isArray(value) ? value.length > 0 : Boolean(value)))

export const jobPreferences = z.object({
  roles: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
  employmentType: z.enum(choices.employmentType).default('Any'),
  experience: z.enum(choices.experience),
  location: z.unknown(),
  workMode: z.unknown(),
}).transform(({ roles, employmentType, experience, location, workMode }, ctx) => {
  const selected = jobSelections.safeParse({ location, workMode })
  if (!selected.success) {
    ctx.addIssue({ code: 'custom', message: 'Invalid location or work mode.' })
    return z.NEVER
  }
  return { roles, employmentType, experience, ...selected.data }
})

export const failures = {
  INVALID_INPUT: [400, 'Provide a valid resumeId.'],
  RESUME_NOT_FOUND: [404, 'Resume not found.'],
  ANALYSIS_MISSING: [409, 'Resume analysis is unavailable.'],
  INVALID_CONTEXT: [422, 'Stored analysis or job preferences are invalid.'],
  DATABASE_UNAVAILABLE: [503, 'Resume storage is temporarily unavailable.'],
  WORKFLOW_ERROR: [500, 'Workflow execution failed.'],
  SEARCH_UNAVAILABLE: [503, 'No searches succeeded. Check SearXNG and its upstream engines.'],
}

const step = z.enum(['initialize', 'retry', 'queryPlanning', 'jobResearch', 'websiteExtraction', 'jobVerification', 'adaptiveResearch', 'recruiterResearch','emailWriting'])
const errorCode = z.enum(Object.keys(failures))
const records = () => z.array(z.record(z.string(), z.unknown())).default([])

export const workflowState = new StateSchema({
  resumeId: workflowInput.shape.resumeId,
  executionId: z.uuid(),
  resumeAnalysis: resumeAnalysis.nullable().default(null),
  jobPreferences: z.object({
    roles: z.array(z.string()), employmentType:z.enum(choices.employmentType).default('Any'), experience: z.enum(choices.experience),
    locations: z.array(z.enum(choices.location)), workModes: z.array(z.enum(choices.workMode)),
  }).nullable().default(null),
  searchQueries: z.array(plannedQuery).default([]),
  agentStatus: planningStatus.nullable().default(null),
  searchResults: z.array(searchCandidate).default([]),
  researchStats: researchStats.nullable().default(null),
  extractedJobs: z.array(extractedJob).default([]),
  extractionStats: z.record(z.string(), z.unknown()).nullable().default(null),
  verifiedJobs: z.array(verifiedJob).default([]),
  adaptive:z.boolean().default(false),
  adaptiveReport:z.record(z.string(),z.unknown()).nullable().default(null),
  verificationStats: verificationStats.nullable().default(null),
  emailBranch:z.record(z.string(),z.unknown()).nullable().default(null),
  strategyStats:z.record(z.string(),z.unknown()).nullable().default(null),
  planningTokens: z.number().default(0),
  reviewContacts:z.array(contact).default([]),
  recruiterContacts: z.array(contact).default([]),
  recruiterStats: recruiterStats.nullable().default(null),
  emailDrafts: records(),
  draftStats:z.record(z.string(),z.number()).nullable().default(null),
  currentStep: step.default('initialize'),
  retryCount: z.number().int().nonnegative().default(0),
  errors: z.array(errorCode).default([]),
  executionLogs: z.array(z.strictObject({
    step, event: z.enum(['completed', 'failed', 'retrying']), at: z.iso.datetime(),
  })).default([]),
  status: z.enum(['running', 'completed', 'failed']).default('running'),
  completedSteps: z.array(step).default([]),
})
