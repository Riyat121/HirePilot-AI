import { asyncHandler } from '../utils/asyncHandler.js'
import { searchSearxng } from '../services/searxngService.js'

export const testSearch = asyncHandler(async (req, res) => {
  const { results, failures } = await searchSearxng(req.body?.query)
  const unavailable = results.length === 0 && failures.length > 0
  res.status(unavailable ? 502 : 200).json({
    success: !unavailable, count: results.length, results, failures,
    ...(unavailable && { message: 'No results returned while search engines reported errors.' }),
  })
})
