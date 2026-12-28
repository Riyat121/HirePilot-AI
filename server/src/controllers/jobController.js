import { z } from 'zod'
import Resume, { choices, jobSelections } from '../models/Resume.js'
import { AppError } from '../utils/AppError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { discoverJobs } from '../services/jobService.js'

const preferences = z.object({
  roles: z.array(z.string().trim().min(1).max(100)).min(1).max(20),
  employmentType: z.enum(choices.employmentType).default('Any'),
  experience: z.enum([...choices.experience, 'Any']),
})

export const discover = asyncHandler(async (req, res) => {
  let input = req.body
  if (input?.resumeId !== undefined) {
    if (!z.string().regex(/^[a-f0-9]{24}$/i).safeParse(input.resumeId).success) {
      throw new AppError('Invalid resume ID.', 400)
    }
    input = await Resume.findOne({ userId:req.session.user.id, _id: input.resumeId, analysis: { $exists: true } })
      .select('roles employmentType location locations experience workMode workModes').lean()
    if (!input) throw new AppError('Analyzed resume not found.', 404)
  }
  const parsed = preferences.safeParse(input)
  if (!parsed.success) throw new AppError('Select valid roles, location, experience and work mode.', 400)
  const selections = jobSelections.safeParse({
    location: input.locations ?? input.location,
    workMode: input.workModes ?? input.workMode,
  })
  if (!selections.success) throw new AppError('Choose valid locations and compatible work modes.', 400)
  const pagination = z.object({
    page: z.number().int().positive().default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
  }).safeParse(req.body)
  if (!pagination.success) throw new AppError('Invalid pagination.', 400)
  const result = await discoverJobs({ ...parsed.data, ...selections.data })
  const { page, pageSize } = pagination.data
  const total = result.jobs.length
  const confirmed = result.jobs.filter(job => !job.missing.length).length
  if (req.body.page !== undefined || req.body.pageSize !== undefined) {
    result.jobs = result.jobs.slice((page - 1) * pageSize, page * pageSize)
  }
  res.json({ success: true, total, confirmed, unverified: total - confirmed, ...result })
})
