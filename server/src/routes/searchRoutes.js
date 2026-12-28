import { Router } from 'express'
import { testSearch } from '../controllers/searchController.js'

const router = Router()
router.post('/test', testSearch)
export default router
