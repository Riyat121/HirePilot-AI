import { withProgress } from '../utils/progressStream.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { saveResume } from '../services/resumeService.js'

export const uploadResume = asyncHandler(async (req, res) => {
  await withProgress(req, res, async options => {
    const resume = await saveResume(req.body, req.file, {...options,userId:req.session.user.id})
    return { statusCode: 201, body: { success: true, id: resume.id } }
  })
})
