import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { env } from '../src/config/env.js'
import { googleJobs, googleQuery } from '../src/services/jobs/serpapi.js'
import { SearchUsage } from '../src/models/JobSearchCache.js'

const query = googleQuery({
  roles: ['Frontend Developer'], experience: 'Any', workModes: ['Flexible'],
}, 'India')
assert.equal(query.engine, 'google_jobs')
assert.equal(query.gl, 'in')
assert.equal(query.hl, 'en')
console.log(query)

if (!env.serpKey) {
  console.error('Set SERPAPI_API_KEY in server/.env before running this live check.')
  process.exitCode = 1
} else {
  try {
    await mongoose.connect(env.mongoUri)
    const [first, concurrent] = await Promise.all([googleJobs(query), googleJobs(query)])
    assert.equal(first, concurrent)
    assert.ok(!first.partialError)
    const usage = () => SearchUsage.findById(new Date().toISOString().slice(0, 7)).lean()
    const before = await usage()
    const repeat = await googleJobs(query)
    assert.equal(repeat.cached, true)
    assert.deepEqual(await usage(), before)
    assert.equal(repeat.listings.length, first.listings.length)
    const linked = repeat.listings.filter(job => job.title && job.company && job.url)
    console.log('Listings', repeat.listings.length, 'with links', linked.length, 'repeat cache hit', repeat.cached)
    assert.ok(linked.length > 0, 'No linked listings available for this live check')
    console.table(linked.map(({ title, company, location, postedAt }) => ({ title, company, location, postedAt })))
  } catch (error) {
    console.error('Live Google Jobs check failed', error.status || error.name)
    process.exitCode = 1
  } finally {
    await mongoose.disconnect()
  }
}
