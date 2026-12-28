import { sendPolicy,addressWarning } from '../../../shared/sendPolicy.mjs'
import { createHash } from 'node:crypto'
import { z } from 'zod'
import MailComposer from 'nodemailer/lib/mail-composer/index.js'
import Application from '../models/Application.js'
import Draft from '../models/EmailDraft.js'
import Resume from '../models/Resume.js'
import { draftContext } from './recruiterReplay.js'
import { inspectJob } from './recruiterEligibility.js'
import { portalInstruction } from './contactEvidence.js'
import { countryFit } from './countryEligibility.js'
import { recipient } from '../agents/emailWriting.js'
import { gmailTransport,testMode } from './googleAccount.js'
import { AppError } from '../utils/AppError.js'

const conflict=message=>new AppError(message,409)
const sha=value=>createHash('sha256').update(value).digest('hex')
const available={$nin:['sending','uncertain','sent']}

export async function approvedContent(draft,userId) {
  if (!draft || String(draft.attachment?.resumeId)!==String(draft.resumeId)) throw conflict('Resume reference unavailable.')
  const resume=await Resume.findOne({_id:draft.resumeId,userId}).select('+file.data file.name file.mimeType portfolio locations location')
  if (!resume?.file.data?.length || resume.file.mimeType!=='application/pdf' || draft.attachment.name!==resume.file.name ||
    /[\r\n]/.test(resume.file.name)) throw conflict('Resume changed. Regenerate and approve again.')
  if (resume.portfolio && !draft.body.includes(resume.portfolio)) throw conflict('Include the original portfolio link before approval.')
  const digest=sha(JSON.stringify([userId,draft.jobId,draft.recipientEmail,draft.subject,draft.body,
    draft.resumeId,resume.file.name,sha(resume.file.data)]))
  return {resume,digest}
}

export async function prepare(user,{executionId,jobId,revision}) {
  const context=draftContext(executionId,jobId)
  if (!context || context.userId!==user.id) throw new AppError('Research session unavailable.',404)
  const {job,contact,resumeId}=context
  const policy=sendPolicy(inspectJob(job),contact)
  if (policy.reason) throw conflict(policy.reason)
  if (portalInstruction(job.description)) throw conflict('The employer requires applications through its portal.')
  const draft=await Draft.findOne({userId:user.id,resumeId,jobId,revision,approvalStatus:'approved',deliveryStatus:available})
    .select('+approvalDigest').lean()
  if (!draft || !z.email().safeParse(draft.recipientEmail).success || !draft.subject || /[\r\n]/.test(draft.subject) || !draft.body)
    throw conflict('Check the recipient and approve the current draft first.')
  if (testMode() && draft.recipientEmail.toLowerCase()!==user.email.toLowerCase())
    throw conflict('Test mode allows only your signed-in email address.')
  if (draft.recipientSource!=='manual' && draft.recipientEmail!==recipient(job,contact))
    throw conflict('Recruitment contact changed. Reopen and approve again.')
  const warning=addressWarning(draft,contact)
  const {resume,digest}=await approvedContent(draft,user.id)
  if (draft.approvalDigest!==digest) {
    await Draft.updateOne({_id:draft._id,revision},{$set:{approvalStatus:'pending'},$inc:{revision:1}})
    throw conflict('Attachment or draft changed. Reopen and approve again.')
  }
  const location=countryFit(job,resume.locations?.length?resume.locations:[resume.location])
  if (location===false) throw conflict('Your location is excluded by the published country restrictions.')
  if (location===null && !policy.details.includes('Unknown location')) throw conflict('Geographic eligibility is not established.')
  const details=policy.details.map(reason=>reason==='Unknown location' && location===null
    ? 'Confirm that you can work from an eligible country listed in the posting.' : reason)
  const summary={sender:user.email,recipient:draft.recipientEmail,subject:draft.subject,attachment:resume.file.name}
  return {draft,resume,summary,digest,details,warning}
}

export async function deliver(user,input,confirmation,transport=gmailTransport) {
  const {resume,draft,summary,digest,details,warning}=await prepare(user,input)
  if (digest!==confirmation.digest || user.email!==confirmation.sender) throw conflict('Confirm the latest email.')
  if (JSON.stringify(details)!==JSON.stringify(confirmation.details ?? []) || warning!==confirmation.warning)
    throw conflict('Review details changed. Open the confirmation dialog again.')
  if (details.length && confirmation.reviewConfirmed!==true)
    throw conflict('Confirm all unresolved eligibility details before sending.')
  const lock=await Draft.findOneAndUpdate({_id:draft._id,revision:input.revision,deliveryStatus:available,
    approvalStatus:'approved',approvalDigest:digest},{$set:{deliveryStatus:'sending',deliveryStarted:new Date()}})
  if (!lock) throw conflict('This application changed or delivery has already started.')
  const id=sha(JSON.stringify([user.id,draft.jobId]))
  let status='failed',messageId,sentAt
  try {
    await Application.findOneAndUpdate({_id:id,status:'failed'},{$set:{userId:user.id,draftId:draft._id,
      sender:summary.sender,recipient:summary.recipient,subject:summary.subject,
      companyName:draft.companyName,jobTitle:draft.jobTitle,status:'sending'}},{upsert:true})
  } catch (error) {
    await Draft.updateOne({_id:draft._id},{$set:{deliveryStatus:'failed'}})
    if (error.code===11000) throw conflict('This job already has a sent or unresolved application. Check Sent Applications.')
    throw new AppError('Could not reserve the application. Nothing was sent.',503)
  }
  try {
    const bytes=await new MailComposer({
      from:{address:user.email},to:{address:draft.recipientEmail},subject:draft.subject,text:draft.body,
      disableFileAccess:true,disableUrlAccess:true,
      attachments:[{filename:resume.file.name,content:resume.file.data,contentType:'application/pdf'}],
    }).compile().build()
    const dispatch=await transport(user)
    status='uncertain'
    messageId=await dispatch(bytes.toString('base64url'))
    if (messageId) { status='sent'; sentAt=new Date() }
  } catch (error) {
    // Only explicit rejections are retryable. Never repeat an ambiguous POST.
    if ([400,401,403,404,413,429].includes(error.response?.status)) status='failed'
  }
  try {
    await Application.updateOne({_id:id,status:'sending'},{$set:{status,gmailMessageId:messageId,sentAt}})
    await Draft.updateOne({_id:draft._id},{$set:{deliveryStatus:status}})
  } catch { return {status:'uncertain'} }
  return {status}
}
