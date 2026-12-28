import { z } from 'zod'

export const plannedQuery = z.strictObject({
  query: z.string().trim().min(1).max(500),
  strategy: z.string().min(1),
  targetSource: z.string().min(1),
  priority: z.number().int().min(1).max(5),
  jobRole: z.string().min(1),
  intent: z.string().min(1),
})

export const queryPlan = z.array(plannedQuery).min(15).max(25)
export const planningStatus = z.strictObject({
  status: z.enum(['completed', 'fallback', 'partial', 'failed']),
  durationMs: z.number().int().nonnegative(),
  generated: z.number().int().nonnegative(),
  fallback: z.number().int().nonnegative(),
  attempts: z.number().int().nonnegative(),
})

export function suggestionSchema(slots) {
  const suggestion = z.strictObject({ focus: z.string(), priority: z.enum(['1', '2', '3', '4', '5']) })
  return z.strictObject(Object.fromEntries(slots.map((_, i) => ['slot' + i, suggestion])))
}
