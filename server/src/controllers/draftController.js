import { approvedContent } from '../services/delivery.js'
import { z } from 'zod'
import { asyncHandler } from '../utils/asyncHandler.js'
import { withProgress } from '../utils/progressStream.js'
import { draftContext } from '../services/recruiterReplay.js'
import { inspectJob } from '../services/recruiterEligibility.js'
import { counters, generateDraft, recipient } from '../agents/emailWriting.js'
import { loadResume } from '../tools/loadResume.js'
import Draft from '../models/EmailDraft.js'

const key={executionId:z.uuid(),jobId:z.string().regex(/^[a-f0-9]{64}$/)}
const revision=z.number().int().positive()
const tone=z.enum(['professional','friendly','concise'])
const schema=z.discriminatedUnion('action',[
  z.strictObject({...key,action:z.literal('generate'),tone:tone.optional()}),
  z.strictObject({...key,action:z.literal('regenerate'),tone,revision}),
  z.strictObject({...key,action:z.literal('save'),revision,recipientEmail:z.union([z.literal(''),z.email().max(254)]).optional(),subject:z.string().trim().min(1).max(240).regex(/^[^\r\n]+$/),body:z.string().trim().min(1).max(8000)}),
  z.strictObject({...key,action:z.enum(['approve','reject']),revision}),
])
const fail=(statusCode,message)=>({statusCode,body:{success:false,message}})

export async function processDraft(input,{signal,progress}) {
  const parsed=schema.safeParse(input)
  if (!parsed.success) return fail(400,'Check the draft fields and try again.')
  const {executionId,jobId,action,tone,revision,subject,body,recipientEmail}=parsed.data
  const context=draftContext(executionId,jobId)
  if (!context) return fail(404,'Research session expired or job unavailable.')
  const {userId,resumeId,job,contact}=context
  if (!inspectJob(job).recruiterDecision.eligible || contact?.status==='portal_only') return fail(409,'This job is unavailable for drafting.')
  if (action==='generate' || action==='regenerate') {
    const start=performance.now()
    const stats=counters(1)
    progress?.('writing',{draftStats:{...stats}})
    try {
      const saved=await loadResume(resumeId,userId)
      const draft=await generateDraft({...context,profile:saved?.profile,tone,revision,signal,stats})
      return {statusCode:200,body:{success:true,draft,draftStats:stats}}
    } catch (error) {
      signal?.throwIfAborted()
      stats.failed++
      return fail(error.statusCode||502,error.isOperational?error.message:'Unable to create a grounded draft. Check the resume or retry.')
    } finally {
      stats.processed=1
      stats.durationMs=Math.round(performance.now()-start)
      progress?.('writing',{draftStats:{...stats}})
    }
  }
  const filter={...(userId && {userId}),resumeId,jobId,revision,deliveryStatus:{$nin:['sent','sending','uncertain']},$and:[
    {$or:[{recipientSource:'manual'},{recipientEmail:recipient(job,contact)}]},
  ]}
  if (action==='save') filter.$or=[{requiredSubject:null},{requiredSubject:subject}]
  const changes=action==='save'?{subject,body,draftStatus:'edited',approvalStatus:'pending'}:
    {approvalStatus:action==='approve'?'approved':'rejected'}
  if (action==='save' && recipientEmail!==undefined) {
    changes.recipientEmail=recipientEmail
    changes.recipientSource='manual'
  }
  if (action==='approve' && userId) {
    const current=await Draft.findOne(filter).lean()
    changes.approvalDigest=(await approvedContent(current,userId)).digest
  } else changes.approvalDigest=null
  const draft=await Draft.findOneAndUpdate(filter,{$set:changes,$inc:{revision:1}},{new:true,runValidators:true}).lean()
  if (!draft) return fail(409,'The draft or contact changed. Reopen the draft and check any required subject.')
  return {statusCode:200,body:{success:true,draft}}
}

export const draftAction=asyncHandler((req,res)=>withProgress(req,res,options=>processDraft(req.body,options)))
