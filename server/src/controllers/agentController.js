import { manualResearch,resumeResearch } from '../services/recruiterReplay.js'
import { withProgress } from '../utils/progressStream.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { runWorkflow } from '../workflows/hirePilot.js'

export const runAgents = asyncHandler(async (req, res) => {
  await withProgress(req, res, options => runWorkflow(req.body, undefined, {...options,userId:req.session.user.id}))
})

export const findRecruitmentEmail = asyncHandler(async (req,res) => {
  await withProgress(req,res,options=>manualResearch(req.body,options))
})

export const resumeRecruiters = asyncHandler(async (req,res) => {
  await withProgress(req,res,options=>resumeResearch(req.body,options))
})
