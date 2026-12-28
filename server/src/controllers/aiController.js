import { z } from 'zod'
import { generateGroq } from '../services/groqService.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { AppError } from '../utils/AppError.js'

const queries = z.strictObject({ queries: z.array(z.string().trim()) }).refine(({ queries }) =>
  queries.length === 5 && queries.every(Boolean) &&
  new Set(queries.map(q => q.toLowerCase().replace(/\s+/g, ' '))).size === 5)

export const testAI = asyncHandler(async (req, res) => {
  const { systemPrompt, userPrompt, prompt, format = 'json', temperature, maxTokens } = req.body ?? {}
  if (!['json', 'text'].includes(format)) throw new AppError('Use json or text for format.', 400)
  const structured = format === 'json'
  if (systemPrompt !== undefined && typeof systemPrompt !== 'string') throw new AppError('Invalid system prompt.', 400)
  const result = await generateGroq({
    userPrompt: userPrompt ?? prompt, temperature, maxTokens,
    systemPrompt: structured
      ? [systemPrompt, 'Return a JSON object with exactly five distinct, non-empty search queries in the queries array.'].filter(Boolean).join('\n')
      : systemPrompt,
    schema: structured ? queries : undefined,
  })
  res.json({ success: true, ...result })
})
