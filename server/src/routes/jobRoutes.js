import { Router } from 'express'
import { discover } from '../controllers/jobController.js'

const router = Router()
router.post('/discover', discover)
export default router
