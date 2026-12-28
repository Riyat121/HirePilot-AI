import { useEffect, useRef, useState } from 'react'
import { postStream } from './researchStream.js'

export function Strategies({events,result,pending}) {
  const stats=result?.strategyStats
  const recent=key=>events.findLast(event=>event[key])?.[key]
  const job=stats?.jobFirst || {queries:recent('stats')?.queriesExecuted,pages:recent('extraction')?.pagesProcessed,
    eligible:recent('recruiter')?.eligibleJobs,published:recent('recruiter')?.jobsWithEmail,review:recent('recruiter')?.needsReview}
  const email=stats?.emailFirst || recent('emailStats')
  const previews=events.filter(e=>e.preview).map(e=>e.preview)
  if (!email && !stats) return null
  return <section className="my-5">
    <div className="grid gap-4 md:grid-cols-2">
      {[[job,'Job-first'],[email,'Email-first']].map(([branch,name])=>
        <div key={name} className="rounded-2xl border border-blue-100 bg-white p-5">
          <h2 className="font-semibold text-[#245ed0]">{name} discovery</h2>
          <p className="mt-2 text-sm">{branch?.published ?? 0} jobs with published contacts &middot; {branch?.review ?? 0} contacts to review</p>
          <p className="mt-1 text-xs text-gray-600">{branch?.queries ?? 0} discovery queries &middot; {branch?.pages ?? 0} pages &middot; {branch?.eligible ?? 0} eligible jobs</p>
          {branch?.durationMs != null && <p className="mt-1 text-xs text-gray-600">{branch.status?.replaceAll('_',' ')} &middot; {(branch.durationMs/1000).toFixed(1)}s &middot; {branch.groqTokens} Groq tokens</p>}
          {branch?.blocked != null && <p className="mt-1 text-xs text-gray-600">{branch.blocked} blocked &middot; {branch.failed} failures &middot; {branch.instructions} explicit application instructions</p>}
          {branch?.plan?.length>0 && <details className="mt-2 text-xs text-gray-600"><summary className="cursor-pointer">Email-first queries</summary>
            {branch.plan.map(query=><p key={query} className="mt-2">{query}</p>)}</details>}
        </div>)}
    </div>
    {stats && <p className="mt-2 text-xs text-gray-600">{stats.duplicates} overlapping records consolidated. Counts above are per strategy before merging.</p>}
    {pending && previews.length>0 && <div className="mt-4 rounded-2xl border bg-white p-4 text-sm">
      <h3 className="font-medium">Latest results &middot; pending final checks</h3>
      {previews.slice(-5).reverse().map((p,index)=><p key={index} className="mt-2">
        <a href={p.sourceUrl} rel="noopener noreferrer" target="_blank" className="text-blue-700">{p.title}</a> &middot; {p.company} &middot; {p.status.replaceAll('_',' ')}
      </p>)}
    </div>}
  </section>
}

export function ResumeResearch({result,onComplete}) {
  const [stats,setStats]=useState()
  const [error,setError]=useState('')
  const request=useRef()
  useEffect(()=>()=>request.current?.abort(),[])
  async function resume() {
    if (request.current) return
    const controller=new AbortController()
    request.current=controller
    setStats({})
    setError('')
    try {
      const data=await postStream('/api/agents/resume',JSON.stringify({executionId:result.executionId}),
        AbortSignal.any([controller.signal,AbortSignal.timeout(150000)]),e=>setStats(e.recruiter))
      if (!data.success) setError(data.message)
      else onComplete(data)
    } catch {
      setError(controller.signal.aborted?'Research paused.':'Connection lost. Please retry.')
    } finally {
      request.current=null
      setStats(null)
    }
  }
  if (!result?.recruiterStats?.deferredCompanies) return null
  return <div className="mb-4 text-sm">
    <button className="rounded-lg bg-blue-700 px-4 py-2 text-white" onClick={stats?()=>request.current?.abort():resume}>
      {stats?'Cancel follow-up':'Resume deferred companies'}
    </button>
    <span className="ml-3" aria-live="polite">{stats ? (stats.processed ?? 0)+' companies processed' : error}</span>
  </div>
}
