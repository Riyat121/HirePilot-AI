import Draft from '../models/EmailDraft.js'
import Resume from '../models/Resume.js'
import { inspectJob } from '../services/recruiterEligibility.js'
import { writeDraft } from '../services/draftWriter.js'
import { AppError } from '../utils/AppError.js'

const active=new Set()
export function recipient(job,contact) {
  return inspectJob(job).recruiterDecision.eligible &&
    contact?.jobId===job.jobId && contact.companyName===job.company &&
    ['published_for_role','published_for_recruitment'].includes(contact.status) &&
    ['direct_application','recruitment_team','hr_department'].includes(contact.contactType) &&
    contact.email && contact.evidence?.toLowerCase().includes(contact.email.toLowerCase()) ? contact.email : ''
}

export async function generateDraft({userId,resumeId,profile,job,contact,tone='professional',revision,signal,stats}) {
  if (!inspectJob(job).recruiterDecision.eligible || contact?.status==='portal_only') throw new AppError('This job is unavailable for drafting.',409)
  const key=resumeId+':'+job.jobId
  if (active.has(key)) throw new AppError('This draft is already being generated.',409)
  active.add(key)
  try {
    const filter={...(userId && {userId}),resumeId,jobId:job.jobId}
    const existing=await Draft.findOne(filter).lean()
    if (['sending','uncertain','sent'].includes(existing?.deliveryStatus)) {
      if (revision!=null) throw new AppError('Delivery already started.',409)
      stats.reused++
      return existing
    }
    const manual=existing?.recipientSource==='manual'
    const recipientEmail=manual?existing.recipientEmail:recipient(job,contact)
    const recipientSource=manual?'manual':recipientEmail?'published':'none'
    if (existing && revision==null) {
      stats.reused++
      if (existing.recipientEmail===recipientEmail) return existing
      const updated=await Draft.findOneAndUpdate({...filter,deliveryStatus:{$nin:['sending','uncertain','sent']},revision:existing.revision},
        {$set:{recipientEmail,recipientSource,approvalStatus:'pending'},$inc:{revision:1}},{new:true}).lean()
      if (!updated) throw new AppError('Draft changed. Reopen it to continue.',409)
      return updated
    }
    if (revision!=null && existing?.revision!==revision) throw new AppError('Draft changed. Reopen it to continue.',409)
    const resume=await Resume.findOne({_id:resumeId,...(userId && {userId})}).select('portfolio github file.name').lean()
    if (!resume || !profile) throw new AppError('Resume unavailable.',404)
    const links={portfolioUrl:resume.portfolio,githubUrl:resume.github || null}
    let groqTokens=0
    const content=await writeDraft(profile,job,contact,links,tone,signal,usage=>{
      groqTokens+=usage.totalTokens
      stats.groqTokens+=usage.totalTokens
    },existing)
    signal?.throwIfAborted()
    const fields={...content,...links,recipientEmail,recipientSource,companyName:job.company,jobTitle:job.title,
      tone,groqTokens,attachment:{resumeId,name:resume.file.name},generatedAt:new Date(),
      draftStatus:'generated',approvalStatus:'pending'}
    const saved=existing ? await Draft.findOneAndUpdate({...filter,deliveryStatus:{$nin:['sending','uncertain','sent']},revision},
      {$set:fields,$inc:{revision:1}},{new:true}).lean()
      : (await Draft.create({...filter,...fields,revision:1})).toObject()
    if (!saved) throw new AppError('Draft changed. Reopen it to continue.',409)
    stats.generated++
    return saved
  } finally { active.delete(key) }
}

export function counters(total) {
  return {total,processed:0,generated:0,reused:0,failed:0,groqTokens:0,durationMs:0}
}

export async function emailWriting(state,config) {
  const start=performance.now()
  const contacts=new Map(state.recruiterContacts.map(c=>[c.jobId,c]))
  const candidates=state.verifiedJobs.filter(job=>job.recruiterDecision?.eligible && contacts.get(job.jobId)?.status!=='portal_only')
  // Restore manual drafts only for jobs present in this run.
  const existing=new Set()
  if (candidates.length) {
    try {
      const keys=await Draft.distinct('jobId',{...(config.configurable?.userId && {userId:config.configurable.userId}),resumeId:state.resumeId,jobId:{$in:candidates.map(j=>j.jobId)}})
      for (const id of keys) existing.add(id)
    } catch { console.warn('[EmailWriting] Could not load previous drafts') }
  }
  const jobs=candidates.filter(job=>existing.has(job.jobId) || (job.verificationStatus==='matched' && recipient(job,contacts.get(job.jobId))))
  const draftStats=counters(jobs.length)
  const emailDrafts=[]
  const report=()=>{
    draftStats.durationMs=Math.round(performance.now()-start)
    config.configurable?.onProgress?.('writing',{draftStats:{...draftStats}})
  }
  report()
  for (const job of jobs) {
    config.signal?.throwIfAborted()
    try {
      const draft=await generateDraft({userId:config.configurable?.userId,resumeId:state.resumeId,profile:state.resumeAnalysis,job,
        contact:contacts.get(job.jobId),signal:config.signal,stats:draftStats})
      emailDrafts.push(draft)
    } catch {
      config.signal?.throwIfAborted()
      draftStats.failed++
    }
    draftStats.processed++
    report()
  }
  const result={emailDrafts,draftStats}
  if (!jobs.length) return result
  return {...result,currentStep:'emailWriting',completedSteps:[...state.completedSteps,'emailWriting'],
    executionLogs:[...state.executionLogs,{step:'emailWriting',event:draftStats.failed?'failed':'completed',at:new Date().toISOString()}]}
}
