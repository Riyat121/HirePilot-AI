import { sendPolicy,addressWarning } from '../../shared/sendPolicy.mjs'
import { createContext,useContext,useEffect,useRef,useState } from 'react'

const Account=createContext(null)
const base=import.meta.env.VITE_API_URL || ''
const button='rounded-lg border border-blue-100 bg-white px-3 py-2 text-sm text-blue-700 hover:bg-blue-50 disabled:opacity-50'
const labels={sending:'Sending',sent:'Sent',uncertain:'Delivery Uncertain',failed:'Failed'}
async function api(path,data) {
  const response=await fetch(base+'/api/'+path,{credentials:'include',cache:'no-store',...(data && {
    method:'POST',headers:{'Content-Type':'application/json','X-HirePilot':'1'},body:JSON.stringify(data)
  })})
  const result=await response.json()
  if (!response.ok) throw Object.assign(new Error(result.message||'Request failed.'),{status:response.status})
  return result
}

export function AccountGate({children}) {
  const [account,setAccount]=useState()
  const [error,setError]=useState('')
  const [applications,setApplications]=useState([])
  const popup=useRef()
  const refresh=()=>api('mail/sent').then(data=>setApplications(data.applications)).catch(()=>setError('Could not load Sent Applications.'))
  async function load() {
    try {
      const next=await api('auth/me')
      setAccount(next)
      if (next.user) await refresh()
      else setApplications([])
    } catch { setError('Could not reach HirePilot. Reload to retry.') }
  }
  useEffect(()=>{
    const status=new URLSearchParams(location.search).get('oauth')
    if (status && window.opener) {
      window.opener.postMessage({oauth:status},location.origin)
      window.close()
      return
    }
    if (status==='failed') setError('Google authorization failed. Try again with the same Google account.')
    function message(e) {
      if (e.origin!==location.origin || e.source!==popup.current || !e.data?.oauth) return
      setError(e.data.oauth==='failed'?'Gmail authorization failed. Use your signed-in account and allow Gmail access.':'')
      load()
    }
    window.addEventListener('message',message)
    window.addEventListener('focus',load)
    load()
    return ()=>{window.removeEventListener('message',message);window.removeEventListener('focus',load)}
  },[])
  async function change(action) {
    setError('')
    try {
      if (action==='connect') {
        popup.current=window.open(base+'/api/auth/gmail','gmail','width=540,height=720')
        if (!popup.current) setError('Allow popups to connect Gmail.')
        return
      }
      const result=await api('auth/'+action,{})
      if (action==='logout') return location.replace('/')
      if (result.revoked===false) setError('Disconnected locally. Remove HirePilot access in your Google Account too.')
      await load()
    } catch {setError('Account request failed. Reload and retry.')}
  }
  return <Account.Provider key={account?.user?.email} value={{account,applications,refresh,change}}>
    {error && <div role="alert" className="p-3 text-center text-sm text-red-700">{error}</div>}
    {account?.user ? children : <main className="mx-auto mt-24 max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center">
      <h1 className="mb-4 text-2xl font-semibold">HirePilot</h1>
      {!account?'Checking session...':account.configured?<a href={base+'/api/auth/google'} className={button}>Sign in with Google</a>:
        <p>Google sign-in is unavailable. Check MongoDB and the server OAuth configuration.</p>}
    </main>}
  </Account.Provider>
}

export function AccountMenu() {
  const {account,change,applications,refresh}=useContext(Account)
  const dialog=useRef()
  return <div className="flex flex-wrap items-center gap-2 text-xs">
    <span>{account.user.email}{account.testMode?' · Self-only test mode':''}</span>
    <button className={button} onClick={()=>change(account.connected?'disconnect':'connect')}>{account.connected?'Disconnect Gmail':'Connect Gmail'}</button>
    <button className={button} onClick={()=>{refresh();dialog.current.showModal()}}>Sent Applications</button>
    <button className={button} onClick={()=>change('logout')}>Sign out</button>
    <dialog ref={dialog} className="m-auto w-[min(95vw,620px)] rounded-2xl p-6 backdrop:bg-black/30">
      <button className={button+' float-right'} onClick={()=>dialog.current.close()}>Close</button>
      <h2 className="mb-5 text-xl font-semibold">Sent Applications</h2>
      {!applications.length && <p>No email activity yet.</p>}
      {applications.map(a=><div key={a._id} className="border-t py-4 text-sm [overflow-wrap:anywhere]">
        <strong>{a.companyName} · {a.jobTitle}</strong>
        <p>{a.recipient} · {labels[a.status]}</p>
        {a.sentAt && <time>{new Date(a.sentAt).toLocaleString()}</time>}
        {a.status==='uncertain' && <p>Check Gmail Sent before taking further action.</p>}
      </div>)}
    </dialog>
  </div>
}

export function SendEmail({draft,executionId,dirty,job,contact}) {
  const {account,refresh}=useContext(Account)
  const [reviewConfirmed,setReviewConfirmed]=useState(false)
  const policy=sendPolicy(job,contact)
  const warning=addressWarning(draft,contact)
  const primary='inline-flex items-center justify-center gap-2 rounded-lg bg-[#245ed0] px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-600 disabled:shadow-none'
  const [preview,setPreview]=useState()
  const [status,setStatus]=useState(draft.deliveryStatus)
  const [error,setError]=useState('')
  const [opening,setOpening]=useState(false)
  const dialog=useRef()
  const sending=useRef(false)
  async function review() {
    setReviewConfirmed(false)
    setOpening(true)
    setError('')
    try {
      const result=await api('mail/preview',{executionId,jobId:draft.jobId,revision:draft.revision})
      setPreview(result)
      dialog.current.showModal()
    } catch(e) {setError(e.message)}
    finally {setOpening(false)}
  }
  const needsCheck=!!preview?.details?.length && !reviewConfirmed
  async function send() {
    if (sending.current || !preview || disabled || needsCheck) return
    sending.current=true
    dialog.current.close()
    setStatus('sending')
    try {
      const data=await api('mail/send',{token:preview.token,confirmed:true,reviewConfirmed})
      setStatus(data.status)
    } catch(e) {
      setStatus(e.status && e.status<500?'failed':'uncertain')
      setError(e.status?e.message:'Check your Gmail Sent folder.')
    } finally {
      sending.current=false
      setPreview(null)
      refresh()
    }
  }
  const reasons=[
    policy.reason,
    !account.connected && 'Connect Gmail to send.',
    dirty && 'Save your changes and approve the updated draft.',
    !dirty && draft.approvalStatus!=='approved' && 'Approve the saved draft first.',
    !dirty && !draft.recipientEmail && 'Enter a recipient email address and save the draft.',
    !dirty && draft.recipientEmail && account.testMode && draft.recipientEmail.toLowerCase()!==account.user.email.toLowerCase() &&
      'Test mode only allows sending to your signed-in address.',
    status==='sent' && 'This application has already been sent.',
    status==='uncertain' && 'Check Gmail Sent. Another attempt is blocked to prevent duplicates.',
  ].filter(Boolean)
  const disabled=opening || status==='sending' || reasons.length>0
  return <>
    <button className={primary} onClick={review} aria-describedby={'send-info-'+draft.jobId} disabled={disabled}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path strokeLinejoin="round" d="M21 3 10 14m11-11-7 18-4-7-7-4 18-7Z"/>
      </svg>
      {opening?'Checking draft...':'Send Email'}
    </button>
    <dialog ref={dialog} className="m-auto w-[min(94vw,500px)] rounded-2xl p-6 backdrop:bg-black/30">
      <h3 className="mb-4 text-lg font-semibold">Confirm Gmail delivery</h3>
      {preview && Object.entries(preview.summary).map(([key,value])=><div className="mb-3 [overflow-wrap:anywhere]" key={key}>
        <span className="block text-xs capitalize text-gray-500">{key}</span>{value}
      </div>)}
      {preview?.warning && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-amber-900">{preview.warning}</p>}
      {!!preview?.details?.length && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
        <strong>Confirm unresolved eligibility details</strong>
        <ul className="my-2 list-disc pl-5">{preview.details.map(reason=><li key={reason}>{reason}</li>)}</ul>
        <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={reviewConfirmed}
          onChange={event=>setReviewConfirmed(event.target.checked)}/>
          I reviewed each item above and confirm I meet the requirements for this opening.
        </label>
      </div>}
      <p className="mb-3">This sends one real email{account.testMode?' to yourself':''}.</p>
      <button className={button} onClick={()=>dialog.current.close()}>Cancel</button>
      <button className={primary+' ml-2'} disabled={disabled || needsCheck} onClick={send}>Confirm and send</button>
    </dialog>
    <div id={'send-info-'+draft.jobId} className="w-full space-y-2 text-sm" aria-live="polite">
      {status && <p className="font-medium">{labels[status]}</p>}
      {error && <p className="text-red-700">{error}</p>}
      {reasons.map(reason=><p key={reason} className="text-slate-600">{reason}</p>)}
      {!status && !!policy.details.length && <p>Confirm before sending: {policy.details.join(' / ')}</p>}
      {!dirty && warning && status!=='sent' && <p className="rounded-lg bg-amber-50 p-3 text-amber-900">{warning}</p>}
    </div>
  </>
}
