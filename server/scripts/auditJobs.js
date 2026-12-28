import { smokeLogin } from '../testSupport/smokeLogin.js'
import { request } from 'playwright-core'
// Run from server with node scripts/auditJobs.js. Uses live providers and isolated storage.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import app from '../src/app.js'
import { matchesTitle } from '../src/services/jobs/matching.js'

const roles = ['Frontend Developer']
for (const title of ['Frontend Engineer', 'Front-end Developer', 'React Developer', 'UI Developer', 'Junior Frontend Developer']) {
  assert.ok(matchesTitle(title, roles), title)
}

const db = await MongoMemoryServer.create()
const client = await request.newContext()
const server = app.listen(0, '127.0.0.1')
try {
  await once(server, 'listening')
  await mongoose.connect(db.getUri())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/jobs/discover'
  const headers = await smokeLogin(client, new URL(url).origin)
  async function search(experience, workMode, pagination = {}) {
    const response = await client.post(url, { headers, timeout:60000,
      data:{ roles, location:'India', experience, workMode, ...pagination },
    })
    const data = await response.json()
    assert.equal(response.status(), 200, data.message)
    for (const stats of Object.values(data.diagnostics)) {
      const accounted = ['invalid', 'inactive', 'title', 'location', 'mode', 'experience', 'duplicate', 'confirmed', 'unverified']
      assert.equal(stats.fetched, accounted.reduce((n, key) => n + stats[key], 0))
    }
    assert.equal(data.total, data.confirmed + data.unverified)
    assert.equal(new Set(data.jobs.map(job => job.url)).size, data.jobs.length)
    console.log(experience, workMode, data.confirmed, 'confirmed,', data.unverified, 'unverified')
    console.table(data.jobs.map(({ company, title, location, workMode, experience, missing }) =>
      ({ company, title, location, workMode, experience, missing: missing.join(', ') })))
    return data
  }
  const strict = await search('Entry level', 'Remote')
  assert.ok(strict.jobs.every(job => job.workMode === 'Remote' || job.missing.includes('work mode')))
  await search('Any', 'Flexible')
  const second = await search('Any', 'Flexible', { page: 2, pageSize: 1 })
  assert.equal(second.jobs.length, second.total > 1 ? 1 : 0)
} finally {
  await client.dispose()
  server.close()
  await mongoose.disconnect()
  await db.stop()
}
