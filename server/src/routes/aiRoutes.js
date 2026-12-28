import { Router } from 'express'
import { testAI } from '../controllers/aiController.js'

const router = Router()
router.post('/test', testAI)
export default router
