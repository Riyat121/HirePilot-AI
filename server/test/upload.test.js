import Job from '../src/models/Job.js'
import { createServer as createHttpServer } from 'node:http'
import { setDefaultBaseUrls } from '@google/genai'
import { env } from '../src/config/env.js'
import ResumeAnalysis from '../src/models/ResumeAnalysis.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { resolve } from 'node:path'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { chromium } from 'playwright-core'
import { PDFDocument } from 'pdf-lib'
import mongoose from 'mongoose'
import app from '../testSupport/authenticatedApp.js'
import Resume from '../src/models/Resume.js'
import { createServer } from '../../client/node_modules/vite/dist/node/index.js'

test('Find Jobs saves one private, readable PDF and its preferences', async t => {
  const liveJobs = process.env.LIVE_JOBS === '1'
  // Keep normal upload tests offline. Live mode uses the actual public feeds.
  env.groqKey = ''
  env.searxngUrl = 'http://127.0.0.1:1'
  env.research.retries = 0
  env.research.delayMs = 0
  env.serpKey = ''
  if (!liveJobs) env.greenhouse = env.lever = env.ashby = ''
  env.geminiKey = 'test-only'
  env.geminiModel = 'test-model'
  const profile = {
    fullName: 'Ada Example', email: null, phoneNumber: null, technicalSkills: [],
    workExperience: [{ title: 'Product Designer', company: null, dates: null, description: null }],
    education: [], projects: [], certifications: [], githubUrl: null, linkedinUrl: null,
    totalProfessionalExperience: null,
  }
  const requests = []
  let output = profile
  const gemini = createHttpServer(async (req, res) => {
    let body = ''
    for await (const part of req) body += part
    requests.push(JSON.parse(body))
    res.setHeader('Content-Type', 'application/json')
    if (requests.length === 1) {
      res.statusCode = 503
      return res.end(JSON.stringify({ error: { code: 503, message: 'temporary' } }))
    }
    const parts = [{ text: JSON.stringify(output) }]
    res.end(JSON.stringify({ candidates: [{ content: { role: 'model', parts } }] }))
  }).listen(0, '127.0.0.1')
  await once(gemini, 'listening')
  setDefaultBaseUrls({ geminiUrl: 'http://127.0.0.1:' + gemini.address().port })
  t.after(() => gemini.close())
  const db = await MongoMemoryServer.create()
  t.after(async () => {
    await mongoose.disconnect()
    await db.stop()
  })
  await mongoose.connect(db.getUri())
  const api = app.listen(0, '127.0.0.1')
  t.after(() => api.close())
  await once(api, 'listening')
  const target = 'http://127.0.0.1:' + api.address().port
  const vite = await createServer({
    root: resolve('../client'), mode: 'test',
    server: { host: '127.0.0.1', port: 0, proxy: { '/api': target } },
  })
  t.after(() => vite.close())
  await vite.listen()
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  await page.goto('http://127.0.0.1:' + vite.httpServer.address().port)
  const submit = page.getByRole('button', { name: 'Find Jobs' })
  await submit.click()
  await page.getByText('Choose a work mode.').waitFor()
  for (const select of await page.locator('select').all()) await select.selectOption({ index: 1 })
  if (liveJobs) {
    const role = page.getByPlaceholder('Add another role')
    for (const name of ['Software Engineer', 'Product Manager']) {
      await role.fill(name)
      await role.press('Enter')
    }
    for (const [i, label] of ['India', 'Senior level', 'Flexible'].entries()) {
      await page.locator('select').nth(i).selectOption({ label })
    }
  }
  const portfolio = page.locator('input[type=url]').first()
  const github = page.locator('input[type=url]').last()
  await portfolio.fill('bad..example.com')
  await github.fill('github.com.fake.org/user')
  await submit.click()
  await page.getByText('Enter a valid portfolio URL.').waitFor()
  await page.getByText('Enter a valid GitHub URL.').waitFor()
  await portfolio.fill('example.com')
  await github.fill('github.com/example')
  await github.blur()
  assert.equal(await portfolio.inputValue(), 'https://example.com')
  assert.equal(await github.inputValue(), 'https://github.com/example')
  await github.fill('')
  assert.equal(await portfolio.evaluate(el => getComputedStyle(el).paddingLeft), '40px')
  const upload = buffer => page.locator('input[type=file]').setInputFiles({
    name: 'resume.pdf', mimeType: 'application/pdf', buffer,
  })
  await upload(Buffer.alloc(5242881))
  await page.getByText(/non-empty PDF/).waitFor()
  await upload(Buffer.from('fake'))
  await submit.click()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.getByRole('alert').textContent(), 'Invalid PDF file.')
  assert.equal(await page.getByRole('status').count(), 0)
  await page.getByLabel('Remove resume').click()
  const pdf = await PDFDocument.create()
  const sheet = pdf.addPage()
  const blank = await pdf.save()
  sheet.drawText('Ada Example - Product Designer')
  const bytes = Buffer.from(await pdf.save())
  await upload(bytes)
  await page.getByText('Preview', { exact: true }).click()
  await page.locator('iframe').waitFor()
  await page.getByText('Hide preview').click()
  assert.equal(await page.locator('iframe').count(), 0)
  const pending = new Promise(resolve => page.route('**/api/resume/upload', resolve, { times: 1 }))
  const response = page.waitForResponse(r => r.url().endsWith('/api/resume/upload'))
  await submit.click()
  const route = await pending
  assert.equal(await page.locator('button[type=submit]').isDisabled(), true)
  assert.equal(await page.getByRole('status').count(), 0)
  const calls = []
  page.on('request', request => { if (/\/api\/(agents|jobs)\//.test(request.url())) calls.push(request) })
  await page.getByText('Uploading resume...', { exact: true }).waitFor()
  const discovery = page.waitForResponse(r => r.url().endsWith('/api/jobs/discover'), { timeout: 30000 })
  await route.continue()
  const result = await response
  assert.equal(result.status(), 200)
  assert.match(result.headers()['content-type'], /text\/event-stream/)
  await page.getByText('Retry research').waitFor()
  const { id } = await Resume.findOne()
  assert.equal(calls.length, 1)
  assert.ok(calls[0].url().endsWith('/api/agents/run'))
  assert.deepEqual(calls[0].postDataJSON(), { resumeId: id })
  // Hold the retry at the network boundary so cancellation is deterministic.
  const paused = new Promise(resolve => page.route('**/api/agents/run', resolve, { times: 1 }))
  await page.getByText('Retry research').click()
  const retry = await paused
  assert.deepEqual(retry.request().postDataJSON(), { resumeId: id })
  await page.getByText('Cancel research').click()
  await page.getByText('Research canceled.').waitFor()
  await retry.abort()
  assert.equal(calls.length, 2)
  await page.getByText('Search job boards').click()
  const jobsResponse = await discovery
  if (liveJobs) {
    assert.equal(jobsResponse.status(), 200)
    const { jobs } = await jobsResponse.json()
    assert.ok(jobs.length > 0)
    console.log('India listings', jobs.length, [...new Set(jobs.map(job => job.source))])
    assert.equal(new Set(jobs.map(job => job.url)).size, jobs.length)
    assert.equal(await Job.countDocuments(), jobs.length)
    assert.ok(jobs.every(job => !job.expiresAt || Date.parse(job.expiresAt) > Date.now()))
    if (jobs.some(job => job.missing.length)) await page.getByLabel(/Include .*unverified preferences/).check()
    const cards = page.locator('article')
    await cards.first().waitFor()
    assert.equal(await cards.first().getByRole('link').getAttribute('href'), jobs[0].url)
    if (jobs.length > 8) {
      await page.getByText('Next', { exact: true }).click()
      assert.equal(await cards.first().getByRole('link').getAttribute('href'), jobs[8].url)
    }
    await page.getByLabel('Filter jobs').fill('___no_matching_company___')
    await page.getByText('Clear filters').click()
    await page.getByLabel('Last 7 days').check()
    assert.equal(await cards.count(), Math.min(8, jobs.filter(job => Date.now() - Date.parse(job.postedAt) <= 604800000).length))
    await page.getByLabel('Last 7 days').uncheck()
    await page.setViewportSize({ width: 375, height: 812 })
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  } else {
    assert.equal(jobsResponse.status(), 503)
    await page.getByText('Retry discovery').waitFor()
  }
  await page.getByText('Edit preferences', { exact: false }).click()
  await page.getByLabel('Remove resume').waitFor()
  const record = await Resume.findById(id)
  assert.equal(record.file.data, undefined)
  assert.equal(record.text, undefined)
  const saved = await Resume.findById(id).select('+text +file.data +analysis')
  const analysis = await ResumeAnalysis.findById(saved.analysis).select('+profile')
  assert.deepEqual(analysis.profile, profile)
  assert.equal(requests.length, 2)
  assert.equal(requests[0].contents[0].parts[0].text, saved.text)
  assert.equal(requests[0].generationConfig.responseMimeType, 'application/json')
  assert.ok(requests[0].generationConfig.responseJsonSchema.properties.projects)
  assert.match(saved.text, /Ada Example/)
  assert.ok(bytes.equals(saved.file.data))
  assert.equal(saved.file.size, bytes.length)
  assert.deepEqual([...saved.roles], liveJobs ? ['Product Designer', 'Software Engineer', 'Product Manager'] : ['Product Designer'])
  assert.equal(saved.portfolio, 'https://example.com')
  assert.equal(saved.github, undefined)
  assert.equal(saved.location, liveJobs ? 'India' : 'Remote')
  assert.equal(saved.experience, liveJobs ? 'Senior level' : 'Entry level')
  assert.equal(saved.workMode, liveJobs ? 'Flexible' : 'Remote')

  async function post(data, overrides = {}) {
    const form = new FormData()
    form.append('resume', new Blob([data], { type: 'application/pdf' }), 'resume.pdf')
    const fields = { roles: '["Engineer"]', portfolio: saved.portfolio, location: saved.location,
      experience: saved.experience, workMode: saved.workMode, ...overrides }
    for (const [key, value] of Object.entries(fields)) form.append(key, value)
    return fetch(target + '/api/resume/upload', { method: 'POST', body: form })
  }
  assert.equal((await post(blank)).status, 422)
  assert.equal((await post(Buffer.alloc(5242881))).status, 413)
  assert.equal((await post(bytes, { github: 'https://example.com' })).status, 400)
  assert.equal((await post(bytes, { roles: '[]' })).status, 400)
  assert.equal(await Resume.countDocuments(), 1)
  assert.equal((await post(bytes, { portfolio: 'https:///example.com' })).status, 400)
  const bare = await post(bytes, { portfolio: 'example.org/work', github: 'github.com/example' })
  assert.equal(bare.status, 201)
  const normalized = await Resume.findById((await bare.json()).id)
  assert.equal(normalized.portfolio, 'https://example.org/work')
  assert.equal(normalized.github, 'https://github.com/example')
  const atLimit = Buffer.alloc(5 * 1024 * 1024, 32)
  const trailer = bytes.lastIndexOf('startxref')
  bytes.copy(atLimit, 0, 0, trailer)
  bytes.copy(atLimit, atLimit.length - (bytes.length - trailer), trailer)
  assert.equal((await post(atLimit)).status, 201)
  assert.equal(requests.length, 2, 'unchanged text reuses cached analysis')
  pdf.addPage().drawText('New project', { y: 200 })
  const changed = await pdf.save()
  output = { ...profile, email: 'invented@example.com' }
  assert.equal((await post(changed)).status, 502)
  output = { fullName: 123 }
  assert.equal((await post(changed)).status, 502)
  assert.equal(await ResumeAnalysis.countDocuments(), 1)
  assert.equal(await Resume.countDocuments(), 3)
  env.geminiKey = ''
  assert.equal((await post(changed)).status, 503)
  env.geminiKey = 'test-only'
  output = profile
  const before = requests.length
  const results = await Promise.all([post(changed), post(changed)])
  assert.deepEqual(results.map(r => r.status), [201, 201])
  assert.equal(requests.length, before + 1)
  await mongoose.disconnect()
  assert.equal((await post(bytes)).status, 503)
})
