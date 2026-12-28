import { asyncHandler } from '../utils/asyncHandler.js'
import { getHealth } from '../services/healthService.js'

export const healthCheck = asyncHandler(async (req, res) => {
  const health = await getHealth()
  res.status(health.success ? 200 : 503).json(health)
})
