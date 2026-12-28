import { draftAction } from '../controllers/draftController.js'
import { Router } from 'express'
import { runAgents, findRecruitmentEmail, resumeRecruiters } from '../controllers/agentController.js'

const router = Router()
router.post('/run', runAgents)
router.post('/recruiter', findRecruitmentEmail)
router.post('/drafts',draftAction)
export default router

router.post('/resume', resumeRecruiters)
