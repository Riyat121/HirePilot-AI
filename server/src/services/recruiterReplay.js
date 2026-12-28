import { z } from 'zod'
import { inspectJob } from './recruiterEligibility.js'
import { researchRecruiters } from '../agents/recruiterResearch.js'

// Only the server can supply job details. No client-provided URLs or eligibility flags.
const snapshots = new Map()
const running = new Set()
const requestSchema = z.strictObject({executionId:z.uuid(),jobId:z.string().regex(/^[a-f0-9]{64}$/)})
const ttl = 30 * 60 * 1000

export function rememberJobs(executionId,jobs,contacts=[],resumeId,userId) {
  if (!executionId || !jobs.length) return
  const records = new Map()
  const waiting = new Set()
  const complete = new Set(contacts.filter(c=>c.status!=='needs_review' && c.status!=='not_found').map(c=>c.jobId))
  for (const job of jobs) {
    const checked = inspectJob(job)
    if (!checked.recruiterDecision.eligible) continue
    const {matchingSkills,missingSkills,...publicJob} = checked
    records.set(checked.jobId,publicJob)
    if (job.recruiterDecision?.reasons.includes('research budget exhausted') && !complete.has(checked.jobId)) waiting.add(checked.jobId)
  }
  if (!records.size) return
  if (snapshots.size>=25) snapshots.delete(snapshots.keys().next().value)
  const snapshot = {records,waiting,resumeId,userId,contacts:new Map(contacts.map(c=>[c.jobId,c])),expires:Date.now()+ttl}
  snapshots.set(executionId,snapshot)
  setTimeout(()=>{if (snapshots.get(executionId)===snapshot) snapshots.delete(executionId)},ttl).unref()
}

export async function manualResearch(input,options) {
  const error = (statusCode,message)=>({statusCode,body:{success:false,message}})
  const parsed = requestSchema.safeParse(input)
  if (!parsed.success) return error(400,'Supply the execution ID and job ID.')
  const {executionId,jobId} = parsed.data
  const run = snapshots.get(executionId)
  const saved = run?.records.get(jobId)
  if (!saved || run.expires<=Date.now()) return error(404,'This job is unavailable or the 30-minute research session has expired.')
  if (!inspectJob(saved).recruiterDecision.eligible) return error(409,'This opening is no longer eligible for research.')
  if (run.busy || running.has(jobId)) return error(409,'Research is already running for this job.')
  running.add(jobId)
  try {
    const result = await researchRecruiters({verifiedJobs:[saved]},{...options,refresh:true})
    const contact = result.recruiterContacts[0]
    if (!contact) return error(503,'Research did not finish. Please retry.')
    run.contacts.set(jobId,contact)
    run.waiting.delete(jobId)
    return {statusCode:200,body:{success:true,contact,recruiterStats:result.recruiterStats}}
  } finally { running.delete(jobId) }
}

export async function resumeResearch(input,options) {
  const parsed = requestSchema.pick({executionId:true}).safeParse(input)
  const run = parsed.success && snapshots.get(parsed.data.executionId)
  const error = (statusCode,message)=>({statusCode,body:{success:false,message}})
  if (!run || run.expires<=Date.now()) return error(404,'Research session missing or expired.')
  if (run.busy || [...run.waiting].some(id=>running.has(id))) return error(409,'Company research is already running.')
  run.busy=true
  try {
    const verifiedJobs = [...run.waiting].map(id=>run.records.get(id)).filter(job=>inspectJob(job).recruiterDecision.eligible)
    const {recruiterContacts,recruiterStats}=await researchRecruiters({verifiedJobs},options)
    options.signal?.throwIfAborted()
    const deferred = new Set(verifiedJobs.map(j=>j.jobId))
    for (const c of recruiterContacts) {
      run.contacts.set(c.jobId,c)
      deferred.delete(c.jobId)
    }
    run.waiting=deferred
    return {statusCode:200,body:{success:true,recruiterContacts,recruiterStats,remainingJobs:deferred.size}}
  } finally { run.busy=false }
}

export function draftContext(executionId,jobId) {
  const run=snapshots.get(executionId)
  const job=run?.records.get(jobId)
  if (!run?.resumeId || !job || run.expires<=Date.now()) return null
  return {userId:run.userId,resumeId:run.resumeId,job,contact:run.contacts.get(jobId)}
}

export function ownsRun(id,userId) {
  const run=snapshots.get(id)
  return !!userId && run?.userId===userId && run.expires>Date.now()
}
