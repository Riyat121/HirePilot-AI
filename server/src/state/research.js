import { z } from 'zod'

export const searchCandidate = z.strictObject({
  title: z.string().min(1), url: z.url(), description: z.string(), sourceDomain: z.string(),
  engine: z.string(), publishedDate: z.iso.datetime().nullable(),
  query: z.string(), strategy: z.string(), jobRole: z.string(), verified: z.literal(false),
})

const count = z.number().int().nonnegative()
export const researchStats = z.strictObject({
  adaptive:z.boolean().default(false),
  sourcesSearched: z.array(z.string()).default([]),
  target: count, rounds: count, queriesGenerated: count, queriesExecuted: count,
  successfulSearches: count, failedSearches: count, retries: count,
  resultsFetched: count, irrelevantRemoved: count, duplicatesRemoved: count,
  overTarget: count, uniqueUrls: count, durationMs: count,
  failedQueries: z.array(z.object({ queryIndex: count, status: count })),
  unavailableEngines: z.array(z.object({ engine: z.string(), reason: z.string(), occurrences: count })),
  status: z.enum(['target_reached', 'insufficient', 'failed']),
})
