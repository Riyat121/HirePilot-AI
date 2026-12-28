import assert from 'node:assert/strict'
import test from 'node:test'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { env } from '../src/config/env.js'
import { createResearchAgent } from '../src/agents/jobResearch.js'
import { candidate, normalizeUrl, urlIdentity } from '../src/tools/candidateUrls.js'
import { buildWorkflow } from '../src/workflows/hirePilot.js'

const settings = { ...env.research, delayMs: 0, target: 50, concurrency: 3, extraRounds: 2, retries: 0 }
const read = async () => ({
  profile: { technicalSkills: ['React'] },
  preferences: { roles: ['Frontend Developer'], experience: 'Entry level', location: 'India', workMode: 'Remote' },
})
const generate = async () => { throw new Error('Offline planner') }
const input = () => ({ executionId: randomUUID(), resumeId: 'a'.repeat(24) })

test('normalization removes trackers but keeps different job IDs and fragments distinct', () => {
  const base = 'https://www.okta.com/company/careers/job-listing/'
  const identity = url => urlIdentity(normalizeUrl(url))
  assert.equal(identity(base + '?gh_jid=8505853&utm_source=web#apply'), identity(base + '?gh_jid=8505853'))
  assert.notEqual(identity(base + '?gh_jid=8505853'), identity(base + '?gh_jid=8505863'))
  assert.notEqual(identity(base + '#/jobs/1'), identity(base + '#/jobs/2'))
  assert.equal(identity(base + '?jk=1&v=3'), identity(base + '?v=3&jk=1'))
  assert.equal(normalizeUrl('javascript:alert(1)'), null)
})

test('screen out a conflicting location seen in the live India search', () => {
  const result = { title: 'Software Developer (Entry Level) at BrainStation • London',
    url: 'https://wellfound.com/jobs/3995132-software-developer-entry-level' }
  assert.equal(candidate(result, { jobRole: 'Software Developer', query: 'Software Developer Entry level India Remote' }), null)
})

test('research respects priority, concurrency and retry accounting', async () => {
  let active = 0
  let peak = 0
  const started = []
  const search = async query => {
    started.push(query)
    peak = Math.max(peak, ++active)
    await sleep(15)
    active--
    if (query === 'first') throw Object.assign(new Error('unavailable'), { statusCode: 504 })
    return { results: [], failures: [] }
  }
  const research = createResearchAgent({ settings: { ...settings, retries: 1 }, search })
  const searchQueries = ['last', 'third', 'second', 'first'].map((query, i) => ({ query, priority: 4 - i }))
  const { researchStats: stats } = await research({ searchResults: [], searchQueries })
  assert.deepEqual(started.slice(0, 3), ['first', 'second', 'third'])
  assert.equal(peak, 3)
  assert.equal(stats.retries, 1)
  assert.equal(stats.successfulSearches, 3)
  assert.equal(stats.failedSearches, 1)
  assert.deepEqual(stats.failedQueries, [{ queryIndex: 3, status: 504 }])
})

test('empty searches replan twice without repeating queries or inventing results', async () => {
  const seen = new Set()
  const search = async query => {
    seen.add(query.toLowerCase())
    return { results: [], failures: [] }
  }
  const graph = buildWorkflow({ read, settings, generate, search })
  const result = await graph.invoke(input())
  assert.equal(result.researchStats.rounds, 3)
  assert.equal(result.researchStats.status, 'insufficient')
  assert.equal(seen.size, new Set([...result.searchQueries.map(q=>q.query.toLowerCase()),...result.emailBranch.stats.plan.map(q=>q.toLowerCase())]).size)
  assert.equal(result.researchStats.queriesExecuted, result.researchStats.queriesGenerated)
  assert.deepEqual(result.searchResults, [])
  assert.deepEqual(result.verifiedJobs, [])
})

test('engine outage is distinct from a successful empty search', async () => {
  const search = async () => ({ results: [], failures: [{ engine: 'duckduckgo', reason: 'blocked' }] })
  const graph = buildWorkflow({ read, settings: { ...settings, engines: ['duckduckgo'], concurrency: 1 }, generate, search })
  const result = await graph.invoke(input())
  assert.equal(result.status, 'failed')
  assert.deepEqual(result.errors, ['SEARCH_UNAVAILABLE'])
  assert.equal(result.researchStats.rounds, 1)
  assert.equal(result.researchStats.unavailableEngines[0].occurrences, 1)
  assert.equal(result.researchStats.queriesExecuted, 1)
  assert.deepEqual(result.searchResults, [])
})
