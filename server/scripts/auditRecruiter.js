import assert from 'node:assert/strict'
// Run from server with a saved JSON response (or the verifiedJobs array).
// Offline by default. Live mode only searches companies, with Groq disabled.
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import { env } from '../src/config/env.js'
import { verifiedJob } from '../src/state/verification.js'
import { recruiterInput } from '../src/services/recruiterEligibility.js'
import { researchRecruiters } from '../src/agents/recruiterResearch.js'

const [, , path,...flags] = process.argv
if (!path) throw new Error('Provide an exported JSON result and optionally --live.')
const input = JSON.parse(readFileSync(path,'utf8'))
let jobs = z.array(verifiedJob).parse(input.verifiedJobs ?? input)
env.groqKey = ''
if (flags.includes('--recheck')) {
  const {default:mongoose} = await import('mongoose')
  const {loadResume} = await import('../src/tools/loadResume.js')
  const {verifyJobs} = await import('../src/agents/jobVerification.js')
  const id = flags[flags.indexOf('--recheck')+1]
  if (!/^[a-f0-9]{24}$/i.test(id)) throw new Error('Supply the resume ID associated with this run.')
  await mongoose.connect(env.mongoUri,{autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:8000})
  try {
    const {profile,preferences} = await loadResume(id)
    const {jobPreferences} = await import('../src/state/workflowState.js')
    const checked = await verifyJobs({extractedJobs:input.extractedJobs,resumeAnalysis:profile,
      jobPreferences:jobPreferences.parse(preferences)})
    jobs = checked.verifiedJobs
  } finally { await mongoose.disconnect() }
}
const {summary,verifiedJobs} = recruiterInput(jobs)
console.log('INPUT',JSON.stringify(summary))
for (const job of verifiedJobs) {
  console.log('DECISION',JSON.stringify([job.company,job.title,job.verificationStatus,
    job.verificationReasons,job.recruiterDecision.reasons]))
}
if (flags.includes('--live')) {
  const progress = []
  const result = await researchRecruiters({verifiedJobs},{
    audit:event=>console.log('TRACE',JSON.stringify(event)),
    progress:(_,event)=>progress.push(event.recruiter),
  })
  console.log('FINAL',JSON.stringify(result.recruiterStats))
  for (const row of result.recruiterContacts) console.log('CONTACT',JSON.stringify([
    row.companyName,row.status,row.email,row.validationStatus,row.sourceUrl.split(/[?#]/)[0],
  ]))
  assert.deepEqual(result.recruiterStats,progress.at(-1))
}
