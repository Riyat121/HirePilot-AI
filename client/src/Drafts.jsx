import { SendEmail } from './Account.jsx'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { postStream } from './researchStream.js'

const Context=createContext(null)
const button='rounded-lg border border-blue-100 px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-50'
const input='mt-1 block w-full rounded-lg border border-gray-200 p-3 text-sm leading-6 focus:border-blue-400'

export function DraftProgress({stats}) {
  if (!stats?.total) return null
  return <p role="status" className="my-3 text-sm text-blue-700">
    Email drafts &middot; {stats.processed}/{stats.total} processed &middot; {stats.generated} created &middot; {stats.reused} reused &middot; {stats.failed} failed &middot; {stats.groqTokens} tokens
  </p>
}

export function GenerateEmail({job}) {
  const ctx=useContext(Context)
  if (!ctx || !job.recruiterDecision?.eligible || job.contact?.status==='portal_only') return null
  const exists=ctx.drafts.some(d=>d.jobId===job.jobId)
  return <div>
    <button className={button} disabled={!!ctx.busy} onClick={()=>ctx.act(job.jobId,{action:'generate'})}>
      {ctx.busy===job.jobId?'Opening draft...':exists?'Open draft':'Generate Email'}
    </button>
    {ctx.error?.id===job.jobId && <p className="text-sm text-red-700">{ctx.error.message}</p>}
  </div>
}

function Editor({draft,preview,result}) {
  const {act,busy}=useContext(Context)
  const [recipient,setRecipient]=useState(draft.recipientEmail || '')
  const [subject,setSubject]=useState(draft.subject)
  const [body,setBody]=useState(draft.body)
  const [tone,setTone]=useState(draft.tone)
  const [copy,setCopy]=useState('')
  const recipientChanged=recipient!==(draft.recipientEmail || '')
  const invalid=recipient && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipient)
  const dirty=recipientChanged || body!==draft.body || subject!==draft.subject
  const perform=(action,values={})=>act(draft.jobId,{action,revision:draft.revision,...values})
  async function copyEmail() {
    try {
      await navigator.clipboard.writeText('Subject: '+subject+'\n\n'+body)
      setCopy('Copied')
    } catch {setCopy('Clipboard unavailable. Select the text to copy.')}
  }
  return <fieldset disabled={!!busy} id={'draft-'+draft.jobId} className="my-4 min-w-0 space-y-4 rounded-2xl border border-gray-200 bg-white p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-base font-semibold">{draft.jobTitle} &middot; {draft.companyName}</h3>
      <span className="rounded-full bg-blue-50 px-3 py-1 capitalize text-blue-700">{dirty?'Unsaved':draft.approvalStatus}</span>
    </div>
    <label className="block">Recipient email
      <input type="email" className={input} value={recipient} placeholder="No confirmed recipient" maxLength={254}
        onChange={e=>setRecipient(e.target.value)} aria-invalid={!!invalid}/>
    </label>
    {invalid ? <p role="alert">Enter a single valid email address or leave it blank.</p> :
      <p className="text-xs text-gray-600">{recipientChanged?'Save the recipient and approve the draft again.':
        draft.recipientSource==='manual'?'Manually supplied recipient. Check before approving.':
        recipient?'Published recruitment contact.':'No confirmed recipient.'}</p>}
    {draft.instructions && <details><summary className="cursor-pointer text-blue-700">Check published instructions</summary><p className="mt-2 whitespace-pre-line">{draft.instructions}</p></details>}
    <label className="block">Subject {draft.requiredSubject && '(required format)'}
      <input className={input} readOnly={!!draft.requiredSubject} value={subject} maxLength={240} onChange={e=>setSubject(e.target.value)}/>
    </label>
    <label className="block">Email body
      <textarea className={input} rows={13} maxLength={8000} value={body} onChange={e=>setBody(e.target.value)}/>
    </label>
    <div className="flex flex-wrap gap-4 text-blue-700">
      {preview && <a href={preview} target="_blank" rel="noreferrer">Preview resume PDF</a>}
      <a href={draft.portfolioUrl} target="_blank" rel="noreferrer">Portfolio</a>
      {draft.githubUrl && <a href={draft.githubUrl} target="_blank" rel="noreferrer">GitHub</a>}
      <span className="text-gray-500">{body.trim().split(/\s+/).filter(Boolean).length} words</span>
    </div>
    <div className="flex flex-wrap gap-2">
      <select aria-label="Writing tone" className={button} value={tone} onChange={e=>setTone(e.target.value)}>
        {['professional','concise','friendly'].map(t=><option key={t} value={t}>{t[0].toUpperCase()+t.slice(1)}</option>)}
      </select>
      <button className={button} disabled={dirty} onClick={()=>{if (window.confirm('Replace this draft and reset approval?')) perform('regenerate',{tone})}}>Regenerate</button>
      <button className={button} disabled={!dirty || !!invalid || !subject.trim() || !body.trim()} onClick={()=>perform('save',{subject,body,...(recipientChanged && {recipientEmail:recipient})})}>Save changes</button>
      <button className={button} disabled={dirty} onClick={()=>perform('approve')}>Approve</button>
      <SendEmail draft={draft} dirty={dirty} executionId={result.executionId}
        job={result.verifiedJobs?.find(j=>j.jobId===draft.jobId)}
        contact={result.recruiterContacts?.find(c=>c.jobId===draft.jobId)}/>
      <button className={button} disabled={dirty} onClick={()=>perform('reject')}>Reject</button>
      <button className={button} onClick={copyEmail}>Copy email</button>
    </div>
    <p role="status">{copy}</p>
  </fieldset>
}

export function Drafts({result,preview,children}) {
  const [drafts,setDrafts]=useState(result.emailDrafts || [])
  const [stats,setStats]=useState()
  const [busy,setBusy]=useState('')
  const [error,setError]=useState()
  const active=useRef()
  useEffect(()=>()=>active.current?.abort(),[])
  async function act(id,data) {
    if (active.current) return
    const controller=new AbortController()
    active.current=controller
    setBusy(id)
    setError(null)
    setStats(null)
    try {
      const res=await postStream('/api/agents/drafts',JSON.stringify({...data,jobId:id,executionId:result.executionId}),
        controller.signal,e=>setStats(e.draftStats))
      if (!res.success) return setError({id,message:res.message})
      setDrafts(old=>[res.draft,...old.filter(d=>d.jobId!==id)])
      requestAnimationFrame(()=>document.getElementById('draft-'+id)?.scrollIntoView({block:'center'}))
    } catch {setError({id,message:'Draft request interrupted. Please retry.'})}
    finally {active.current=null; setBusy('')}
  }
  return <Context.Provider value={{act,busy,error,drafts}}>
    <section className="my-6">
      <h2 className="text-xl font-semibold">Email Drafts ({drafts.length})</h2>
      <p className="mt-2 text-sm text-gray-600">Approve the saved draft, then review and confirm each email before sending.</p>
      {!drafts.length && <p className="mt-1 text-sm text-gray-600">Choose Generate Email on an eligible job to start a draft.</p>}
      <DraftProgress stats={stats}/>
      {error && <p role="alert" className="text-sm text-red-700">{error.message}</p>}
      {drafts.map(d=><Editor key={d.jobId+':'+d.revision} draft={d} result={result} preview={preview}/>)}
    </section>
    {children}
  </Context.Provider>
}
