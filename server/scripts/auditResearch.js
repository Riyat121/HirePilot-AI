// Live smoke test. No writes, no resume data, no requests to result URLs.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { planQueries } from '../src/agents/queryPlanning.js'
import { createResearchAgent } from '../src/agents/jobResearch.js'
import { env } from '../src/config/env.js'
import { urlIdentity } from '../src/tools/candidateUrls.js'

const research = createResearchAgent()
for (const role of ['Frontend Developer', 'Software Developer']) {
  const state = {
    executionId: randomUUID(), searchQueries: [], searchResults: [],
    jobPreferences: { roles: [role], locations: ['India'], workModes: ['Remote'], experience: 'Entry level' },
    resumeAnalysis: { technicalSkills: [] },
  }
  for (let round = 0; round <= env.research.extraRounds; round++) {
    const plan = await planQueries(state)
    state.searchQueries.push(...plan.searchQueries)
    Object.assign(state, await research(state))
    if (state.researchStats.status !== 'insufficient') break
  }
  const stats = state.researchStats
  console.log('SUMMARY', role, JSON.stringify({...stats,failedQueries:undefined}))
  const jobs = state.searchResults
  console.log('SOURCES', [...new Set(jobs.map(item => item.strategy))].join(','))
  const domains = new Set()
  for (const item of jobs) {
    if (domains.has(item.sourceDomain)) continue
    domains.add(item.sourceDomain)
    if (domains.size <= 6) console.log('SAMPLE', item.title.slice(0, 90), item.url.split('?')[0].slice(0, 170))
  }
  assert.equal(jobs.length, new Set(jobs.map(item => urlIdentity(item.url))).size)
  assert.equal(stats.resultsFetched, stats.uniqueUrls + stats.irrelevantRemoved + stats.duplicatesRemoved + stats.overTarget)
  assert.equal(stats.queriesExecuted, stats.failedSearches + stats.successfulSearches)
  assert.ok(jobs.length <= stats.target && jobs.every(item => item.verified === false))
  if (!jobs.length) process.exitCode = 1
}
