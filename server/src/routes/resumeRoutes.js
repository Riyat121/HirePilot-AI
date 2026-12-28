import { Router } from 'express'
import { uploadResume } from '../controllers/resumeController.js'
import { resumeUpload } from '../middleware/resumeUpload.js'

const router = Router()
router.post('/upload', resumeUpload, uploadResume)
export default router
