import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { spawnSync } from 'node:child_process'
import { MongoMemoryServer } from 'mongodb-memory-server'
import mongoose from 'mongoose'
import app from '../testSupport/authenticatedApp.js'
import Resume from '../src/models/Resume.js'
import ResumeAnalysis from '../src/models/ResumeAnalysis.js'
import { buildWorkflow, runWorkflow } from '../src/workflows/hirePilot.js'

import { env } from '../src/config/env.js'

// Exercise the deterministic path without invoking external services.
env.groqKey = ''
const offline = {
  settings: { ...env.research, delayMs: 0, extraRounds: 0 },
  search: async () => ({ results: [], failures: [] }),
}
const resumeId = () => new mongoose.Types.ObjectId().toString()
const invoke = (graph, id) => graph.invoke({ executionId: randomUUID(), resumeId: id })

test('initialization loads only an existing analyzed resume and validates state', async t => {
  const db = await MongoMemoryServer.create()
  t.after(async () => { await mongoose.disconnect(); await db.stop() })
  await mongoose.connect(db.getUri())
  const server = app.listen(0, '127.0.0.1')
  t.after(() => server.close())
  await once(server, 'listening')
  const post = async body => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/agents/run', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    return { status: response.status, body: await response.json() }
  }
  const logs = []
  t.mock.method(console, 'info', (...args) => logs.push(args))
  for (const body of [{}, { resumeId: 'invalid' }, { resumeId: { $ne: null } }, { resumeId: resumeId(), retryCount: 5 }]) {
    const bad = await post(body)
    assert.equal(bad.status, 400)
    assert.deepEqual(bad.body.errors, ['INVALID_INPUT'])
  }
  const missing = await post({ resumeId: resumeId() })
  assert.equal(missing.status, 404)
  assert.equal(missing.body.retryCount, 0)

  // Test-only records in an isolated database. No document is uploaded or sent to an LLM.
  const id = resumeId()
  const input = { resumeId: id }
  await Resume.collection.insertOne({
    _id: new mongoose.Types.ObjectId(id), userId:'test-user', analysis: 'test-link', roles: ['Frontend Developer'],
    location: 'India', workMode: 'Remote', experience: 'Entry level',
    text: 'private-resume-text', portfolio: 'https://private.example.com',
  })
  assert.equal((await post(input)).status, 409)
  await ResumeAnalysis.create({ _id: 'test-link', profile: { fullName: 123 }, model: 'test' })
  assert.equal((await post(input)).status, 422)
  await ResumeAnalysis.updateOne({ _id: 'test-link' }, { $set: { profile: { email: 'private@example.com' } } })
  const graph = buildWorkflow(offline)
  const state = await invoke(graph, id)
  assert.equal(state.status, 'completed')
  assert.equal(state.resumeAnalysis.email, 'private@example.com')
  assert.deepEqual(state.jobPreferences.locations, ['India'])
  assert.deepEqual(state.jobPreferences.workModes, ['Remote'])
  assert.equal(state.agentStatus.status, 'fallback')
  assert.ok(state.searchQueries.length >= 15)
  for (const key of ['searchResults', 'extractedJobs', 'verifiedJobs', 'recruiterContacts', 'emailDrafts']) {
    assert.deepEqual(state[key], [])
  }
  await Resume.updateOne({ _id: id }, { locations: ['India', 'Pune, India'], workModes: ['Remote', 'Hybrid'] })
  const multi = await invoke(graph, id)
  assert.deepEqual(multi.jobPreferences.locations, ['India', 'Pune, India'])
  assert.deepEqual(multi.jobPreferences.workModes, ['Remote', 'Hybrid'])
  const first = await runWorkflow(input, graph)
  const second = await runWorkflow(input, graph)
  assert.equal(first.statusCode, 200)
  assert.equal(first.body.status, 'completed')
  assert.deepEqual(first.body.completedSteps, ['initialize', 'queryPlanning', 'jobResearch', 'websiteExtraction', 'jobVerification', 'recruiterResearch'])
  assert.ok(first.body.durationMs >= 0)
  assert.notEqual(first.body.executionId, second.body.executionId)
  assert.equal(first.body.executionLogs.length, 6)
  assert.equal(first.body.executionLogs[0].event, 'completed')
  assert.ok(!JSON.stringify(logs).includes('Frontend Developer'))
  assert.ok(first.body.searchQueries.every(item => item.jobRole === 'Frontend Developer'))
  const exposed = JSON.stringify([logs, first.body, second.body])
  for (const secret of [id, 'private', 'resumeAnalysis', 'jobPreferences']) {
    assert.ok(!exposed.includes(secret))
  }
  await Resume.updateOne({ _id: id }, { roles: [] })
  assert.equal((await post(input)).status, 422)
})

test('transient storage errors retry then recover with isolated state', async () => {
  let calls = 0
  const graph = buildWorkflow({ ...offline, maxRetries: 1, read: async () => {
    if (!calls++) throw Object.assign(new Error('sensitive'), { name: 'MongoNetworkError' })
    return { profile: { technicalSkills: ['React'] }, preferences: {
      roles: ['Developer'], location: 'India', workMode: 'Flexible', experience: 'Entry level',
    } }
  } })
  const state = await invoke(graph, resumeId())
  assert.equal(state.status, 'completed')
  assert.equal(state.retryCount, 1)
  assert.deepEqual(state.executionLogs.map(item => item.event), ['failed', 'retrying', 'completed', 'completed', 'completed', 'completed', 'completed', 'completed'])
  assert.deepEqual(state.completedSteps, ['initialize', 'queryPlanning', 'jobResearch', 'websiteExtraction', 'jobVerification', 'recruiterResearch'])
  const second = await invoke(graph, resumeId())
  assert.equal(second.retryCount, 0)
  assert.deepEqual(second.errors, [])
})

test('retry exhaustion and unexpected failures return sanitized errors', async t => {
  const logs = []
  t.mock.method(console, 'info', (...args) => logs.push(args))
  for (const [name, limit, expected, retries] of [
    ['MongoNetworkTimeoutError', 1, 503, 1], ['MongoNetworkError', 0, 503, 0], ['Error', 2, 500, 0],
  ]) {
    let calls = 0
    const graph = buildWorkflow({ maxRetries: limit, read: async () => {
      calls++
      throw Object.assign(new Error('sensitive'), { name })
    } })
    const { statusCode, body } = await runWorkflow({ resumeId: resumeId() }, graph)
    assert.equal(statusCode, expected)
    assert.equal(body.retryCount, retries)
    assert.equal(calls, retries + 1)
    assert.equal(body.status, 'failed')
    assert.deepEqual(body.completedSteps, [])
    assert.ok(!JSON.stringify([body, logs]).includes('sensitive'))
  }
})

test('production denies anonymous workflow requests', () => {
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `
    import app from './src/app.js'
    import { once } from 'node:events'
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/agents/run', { method: 'POST' })
    server.close()
    if (response.status !== 401) process.exitCode = 1
  `], { env: { ...process.env, NODE_ENV: 'production', CORS_ORIGIN:'https://app.example.org', OAUTH_BASE_URL:'https://api.example.org' }, timeout: 30000 })
  assert.equal(child.status, 0)
})
