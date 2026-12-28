import { useEffect, useRef, useState } from 'react'
import { postStream } from './researchStream.js'

const statusText = {
  published_for_role: 'Published for this role',
  published_for_recruitment: 'Published for recruitment',
  needs_review: 'Contact needs review',
  portal_only: 'Portal applications only',
  not_found: 'No published recruitment email found',
}

export function RecruiterProgress({ stats }) {
  if (!stats) return null
  const metrics = [
    ['Companies in progress', stats.activeCompanies],
    ['Companies processed', stats.processed + ' / ' + stats.companies],
    ['Published recruitment emails', stats.publishedEmails],
    ['Needs review', stats.needsReview],
    ['Portal only', stats.portalOnly],
    ['Not found', stats.notFound],
  ]
  return <section className="my-4 rounded-2xl border border-blue-100 bg-white p-5">
    <h2 className="mb-3 font-medium text-[#245ed0]">Job-first recruiter research</h2>
    <p className="my-3 text-sm text-gray-600">{stats.eligibleJobs} eligible for research from {stats.matchedJobs} matched and {stats.reviewJobs} needing review. {stats.validCompanies} listings name an employer and {stats.identifiedDomains} have a known domain.</p>
    {!stats.companies && <p className="text-sm">No eligible companies to research. {stats.matchedJobs + stats.reviewJobs === 0 ? 'No matched or review jobs were returned.' : 'Check employer and role evidence on each card.'}</p>}
    {Object.entries(stats.skipped).map(([reason,n])=><p key={reason} className="text-xs text-gray-600">Skipped {n} &middot; {reason}</p>)}
    {stats.deferredCompanies>0 && <p>{stats.deferredCompanies} companies deferred when the research budget ended. Resume the remaining companies below.</p>}
    {!!stats.companies && <p className="my-2 text-xs text-gray-600">Recruiter budget at last update &middot; {Math.ceil(stats.remainingMs/1000)}s left of {stats.budgetMs/1000}s</p>}
    {!!stats.companies && <dl className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
      {metrics.map(([key,value])=><div key={key}>
        <dt className="text-xs text-gray-600">{key}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums">{value}</dd>
      </div>)}
    </dl>}
    {stats.failedAttempts > 0 && <p className="mt-3 text-xs text-gray-600">{stats.failedAttempts} research attempts failed or were restricted. Coverage may be incomplete.</p>}
  </section>
}

export function RecruitmentContact({ contact, applicationUrl }) {
  const [copy,setCopy] = useState('')
  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(contact.email)
      setCopy('Copied')
    } catch { setCopy('Select the address to copy manually') }
  }
  if (!contact) return null
  return <section aria-label="Recruitment contact" className="space-y-2 rounded-xl border border-blue-100 bg-blue-50/40 p-4 text-sm">
    <h3 className="font-medium text-[#245ed0]">{statusText[contact.status]}</h3>
    {contact.email && <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="select-all">{contact.email}</span>
        <button type="button" className="rounded-md border border-blue-100 bg-white px-2 py-1 text-xs text-blue-700" onClick={copyEmail}>Copy email</button>
        <span aria-live="polite" className="text-xs">{copy}</span>
      </div>
      <p>{contact.contactType.replaceAll('_',' ')} · Evidence confidence {contact.confidenceScore}/100</p>
      <p className="text-xs text-gray-600">{contact.validationStatus==='mx_present' ? 'Domain has mail routing. Mailbox delivery is unverified.' : 'Mail routing unconfirmed. Check the address manually.'}</p>
    </>}
    {contact.evidence && <blockquote className="border-l-2 border-blue-200 pl-3 text-xs text-gray-700">{contact.evidence}</blockquote>}
    <div className="flex flex-wrap gap-4 text-[#245ed0]">
      <a href={contact.sourceUrl} target="_blank" rel="noopener noreferrer">{contact.evidence ? 'Source evidence' : 'View posting'}</a>
      {applicationUrl && <a href={applicationUrl} target="_blank" rel="noopener noreferrer">Application link ↗</a>}
    </div>
  </section>
}

export function ManualRecruitment({ job }) {
  const [message,setMessage] = useState('')
  const active = useRef(null)
  const [pending,setPending] = useState(false)
  useEffect(()=>()=>active.current?.abort(),[])
  async function findEmail() {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setPending(true)
    setMessage('Checking company sources...')
    try {
      const result = await postStream('/api/agents/recruiter', JSON.stringify({
        executionId:job.executionId, jobId:job.jobId,
      }),AbortSignal.any([controller.signal,AbortSignal.timeout(150000)]),event=>{
        if (event.recruiter) setMessage('Searching company sources ('+event.recruiter.searches+' queries)')
      })
      if (!result.success) return setMessage(result.message)
      job.onLookup(result.contact)
      setMessage(result.recruiterStats.failedAttempts ? 'Some sources were unavailable. Coverage is incomplete.' : 'Research completed for this job.')
    } catch {
      setMessage(controller.signal.aborted ? 'Research canceled.' : 'Could not finish research. Please retry.')
    } finally {
      setPending(false)
      active.current = null
    }
  }
  return <>
    {job.contact && <RecruitmentContact contact={job.contact} applicationUrl={job.applicationUrl}/>}
    {job.recruiterDecision?.eligible && <div>
      <button className="rounded-lg border border-blue-200 bg-white px-3 py-2 text-sm text-blue-700 hover:bg-blue-50"
        onClick={pending ? ()=>active.current?.abort() : findEmail}>{pending ? 'Cancel email research' : 'Find Recruitment Email'}</button>
      {message && <p className="mt-2 text-xs text-gray-600" aria-live="polite">{message}</p>}
      {job.verificationStatus==='needs_review' && <p className="mt-2 text-xs text-gray-600">Research only. Eligibility requires review.</p>}
    </div>}
  </>
}
