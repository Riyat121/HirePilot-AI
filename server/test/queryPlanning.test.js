import assert from 'node:assert/strict'
import test from 'node:test'
import { planQueries } from '../src/agents/queryPlanning.js'
import { queryPlan } from '../src/state/queryPlan.js'

const roles = ['Frontend Developer', 'Software Developer', 'Product Designer', 'Data Analyst']
const today = new Date('2026-12-26T12:00:00Z')
function context(selected, modes = ['Remote']) {
  return {
    jobPreferences: { roles: selected, locations: ['India'], experience: 'Entry level', workModes: modes },
    resumeAnalysis: { technicalSkills: [] },
  }
}

function check(plan, selected) {
  const queries = queryPlan.parse(plan.searchQueries)
  assert.deepEqual(new Set(queries.map(q => q.jobRole)), new Set(selected))
  assert.equal(new Set(queries.map(q => q.query.toLowerCase())).size, queries.length)
  assert.equal(plan.agentStatus.generated + plan.agentStatus.fallback, queries.length)
  for (const entry of queries) {
    assert.ok(entry.query.includes(entry.jobRole))
    assert.match(entry.query, /Entry level India Remote/)
  }
  for (const strategy of ['direct', 'alternative_title', 'skills', 'experience', 'location', 'remote',
    'linkedin', 'startup', 'careers', 'greenhouse', 'lever', 'ashby', 'application_email', 'recent']) {
    assert.ok(queries.some(q => q.strategy === strategy))
  }
}

test('deterministic fallback supports multiple professions without personal information', async () => {
  const selected = [...roles, 'Technical Recruiter', 'Accountant']
  const state = context(selected)
  state.resumeAnalysis = {
    fullName: 'Confidential Person', phoneNumber: '+91 1234567890', email: 'private@example.com',
    workExperience: [{ description: 'Sensitive experience' }],
    technicalSkills: ['Excel', 'private@example.com', 'Confidential Person', 'Sensitive experience'],
  }
  let prompt
  const generate = async input => { prompt = input.userPrompt; throw new Error('offline') }
  const result = await planQueries(state, { today, generate })
  check(result, selected)
  assert.equal(result.agentStatus.status, 'fallback')
  assert.deepEqual((await planQueries(state, { today, generate })).searchQueries, result.searchQueries)
  assert.match(prompt, /Excel/)
  assert.doesNotMatch(JSON.stringify([prompt, result]), /private|confidential|person|123456|sensitive/i)
  assert.ok(result.searchQueries.some(q => q.query.includes('after:2026-12-19')))
})

test('rejects unsafe roles before any model call', async () => {
  let called = false
  for (const role of ['name@example.org', 'Candidate Name', 'Call 9876543210']) {
    const state = context([role])
    state.resumeAnalysis.fullName = 'Candidate Name'
    await assert.rejects(planQueries(state, { generate: async () => { called = true } }), { statusCode: 422 })
  }
  assert.equal(called, false)
})

test('repetitive and unsafe terms are replaced and regeneration is bounded', async () => {
  const state = context(['Accountant'], ['On-site'])
  let calls = 0
  const result = await planQueries(state, { generate: async ({userPrompt}) => {
    calls++
    return { output: Object.fromEntries(Array.from({ length: Object.keys(JSON.parse(userPrompt).slots).length }, (_, i) => ['slot' + i, {
      priority: '2', focus: ['private@example.org', 'Remote jobs', 'Tax audit', 'audit tax'][i % 4],
    }])) }
  } })
  assert.equal(calls, 2)
  assert.equal(result.agentStatus.generated, 1)
  assert.equal(result.agentStatus.status, 'partial')
  assert.ok(result.searchQueries.every(q => q.query.includes('On-site') && !/remote|@/i.test(q.query)))
})

test('multiple locations and work modes stay within the selected sets', async () => {
  const state = context(['Accountant', 'Content Writer'], ['Hybrid', 'On-site'])
  state.jobPreferences.locations = ['Pune, India', 'Mumbai, India']
  const { searchQueries } = await planQueries(state, { generate: async () => { throw new Error('offline') } })
  for (const role of state.jobPreferences.roles) {
    const queries = searchQueries.filter(item => item.jobRole === role)
    for (const phrase of [...state.jobPreferences.locations, ...state.jobPreferences.workModes]) {
      assert.ok(queries.some(item => item.query.includes(phrase)))
    }
    assert.ok(queries.every(item => !/remote|work from home/i.test(item.query)))
  }
})

test('live Groq produces at least 15 distinct focuses for each requested role',
  { skip: process.env.LIVE_PLANNER !== '1' }, async () => {
    for (const role of roles) {
      const result = await planQueries(context([role]))
      check(result, [role])
      console.log(role, result.agentStatus.generated, 'generated,', result.agentStatus.fallback, 'fallback')
      assert.ok(result.agentStatus.generated >= 15, role)
    }
  })
