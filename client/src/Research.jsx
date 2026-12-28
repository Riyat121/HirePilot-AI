import { Drafts, DraftProgress, GenerateEmail } from './Drafts.jsx'
import { Strategies, ResumeResearch } from './Strategies.jsx'
import { RecruiterProgress, ManualRecruitment, RecruitmentContact } from './Recruiter.jsx'
import { VerificationProgress, VerificationDetails, groups, ExtractionProgress, JobFacts, ResearchLists } from './Extraction.jsx'
import { useState } from 'react'
import Results from './Results.jsx'

const labels = {
  writing:'Writing application emails',
  emailFirst:'Searching for application instructions', opportunity:'Reviewing opportunities',
  recruiting: 'Researching published recruitment contacts',
  adaptive: 'Searching alternative sources', verifying: 'Checking job eligibility', extracting: 'Extracting job details',
  analyzing: 'Analyzing resume', initializing: 'Loading resume analysis',
  planning: 'Planning search strategies', planned: 'Search strategies ready',
  searching: 'Searching multiple websites', collecting: 'Collecting opportunities',
  deduplicating: 'Removing duplicates', batch: 'Search batch processed', completed: 'Research completed',
}
const button = 'rounded-lg border border-[#dce3f0] bg-white px-4 py-2 text-sm font-medium text-[#245ed0] hover:bg-blue-50'
const panel = 'rounded-2xl border border-[#e5e6e9] bg-white p-5'

function Activity({ events, result, stats }) {
  const plans = events.filter(event => ['planned','adaptive'].includes(event.step))
  const queries = result?.searchQueries ?? plans.flatMap(plan => plan.queries)
  return <details className={panel + ' my-5 text-sm'}>
    <summary className="cursor-pointer font-medium">Agent Activity · {queries.length} generated queries</summary>
    <p className="mt-4 text-gray-600">Search engines · {stats.sourcesSearched?.join(', ') || 'None yet'}</p>
    <p className="mt-1">{stats.duplicatesRemoved ?? 0} duplicates removed · {stats.failedSearches ?? 0} failed searches</p>
    {stats.unavailableEngines?.map(({ engine, reason }) =>
      <p key={engine + reason} className="mt-1 text-amber-800">{engine} ({reason})</p>)}
    {result?.adaptiveReport && <p className="mt-2">Follow-up research &middot; {result.adaptiveReport.outcome.replaceAll('_',' ')} &middot; {result.adaptiveReport.newJobs} additional jobs</p>}
    {result?.sourceDiagnostics?.map(r=><details key={r.domain} className="mt-3">
      <summary className="cursor-pointer">{r.domain} &middot; {r.pages} pages &middot; {r.extracted} jobs &middot; {r.blocked} blocked &middot; {r.failed} failed</summary>
      <p>{r.matched} matched, {r.review} for review, {r.rejected} excluded</p>
      {Object.entries(r.reasons).map(([reason,count])=><p key={reason}>{reason.replaceAll('_',' ')} ({count})</p>)}
    </details>)}
    <div className="mt-4 grid gap-5 md:grid-cols-2">
      <ol className="max-h-80 list-decimal space-y-2 overflow-auto pl-6 pr-2">
        {queries.map((item,i) => <li key={i}>{item.query}</li>)}
      </ol>
      <ul className="max-h-80 space-y-2 overflow-auto text-gray-600">
        {[...events, ...(result?.executionLogs ?? [])].map(({ at, step, event, status, queryIndex }, i) =>
          <li key={i}>{new Date(at).toLocaleTimeString()} · {labels[step] || step} {event || status}
            {queryIndex != null && ' · Query ' + (queryIndex + 1)}</li>)}
      </ul>
    </div>
  </details>
}

function Candidates({ items }) {
  const [source, setSource] = useState('')
  const [role, setRole] = useState('')
  const [term, setTerm] = useState('')
  const filtered = items.filter(item => (!source || item.sourceDomain === source) && (!role || item.jobRole === role)
    && [item.title, item.description, item.sourceDomain, item.jobRole, item.company, item.requiredSkills, item.location].join(' ').toLowerCase().includes(term.trim().toLowerCase()))
  if (!items.length) return <p className={panel}>No research candidates found. Try other preferences or search job boards.</p>
  return <>
    <div className="grid gap-3 sm:grid-cols-3">
      <input aria-label="Keyword" type="search" className="field" placeholder="Search by keyword" value={term} onChange={e => setTerm(e.target.value)}/>
      <select className="field" aria-label="Source domain" value={source} onChange={e => setSource(e.target.value)}>
        <option value="">All sources</option>
        {[...new Set(items.map(item => item.sourceDomain))].sort().map(name => <option key={name}>{name}</option>)}
      </select>
      <select className="field" aria-label="Role" value={role} onChange={e => setRole(e.target.value)}>
        <option value="">All roles</option>
        {[...new Set(items.map(item => item.jobRole))].map(name => <option key={name}>{name}</option>)}
      </select>
    </div>
    <p className="my-5 text-sm text-gray-600">{filtered.length} results with unverified availability · Check availability and eligibility at the source.</p>
    {!filtered.length && <button className={button} onClick={() => { setTerm(''); setSource(''); setRole('') }}>Clear filters</button>}
    <div className="grid gap-4 md:grid-cols-2">
      {filtered.map((item,index) => <article className={panel + ' flex min-w-0 flex-col gap-3'} key={item.url + ':' + index}>
        <header className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
          {item.sourceDomain}<span className="rounded-full bg-[#eff4ff] px-3 py-1 text-xs text-[#315bb4]">{groups[item.verificationStatus] || 'Unverified'}</span>
        </header>
        <h2 className="text-lg font-semibold tracking-tight">{item.title}</h2>
        <p className="text-sm leading-6 text-gray-600">{item.description || 'No description available.'}</p>
        {item.strategies && <p className="text-xs text-gray-600">{item.strategies.map(k=>k==='jobFirst'?'Job-first':'Email-first').join(' + ')}{item.postingDateCheck && ' / Posting date: '+item.postingDateCheck}</p>}
        {item.verificationStatus && <VerificationDetails job={item}/>}
        {item.verificationStatus && <ManualRecruitment key={item.jobId} job={item}/>}
        <GenerateEmail job={item}/>
        {item.alternatives?.map(c=><RecruitmentContact key={c.email} contact={c}/>)}
        {item.evidence && <JobFacts job={item}/>}
        <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3 text-xs text-gray-600">
          <span>{item.jobRole}{item.publishedDate && ' · ' + new Date(item.publishedDate).toLocaleDateString('en-IN')}</span>
          <a href={item.url} target="_blank" rel="noopener noreferrer" className={button}>View Source</a>
        </footer>
      </article>)}
    </div>
  </>
}

export default function Research({ preview, search, run, cancel, retry }) {
  const [boards, setBoards] = useState(false)
  const { events, pending, error } = run
  const [continued,setContinued]=useState(null)
  const result=run.result && continued?.executionId===run.result.executionId ? continued : run.result
  function onComplete(data) {
    const contacts=new Map(result.recruiterContacts.map(c=>[c.jobId,c]))
    for (const row of data.recruiterContacts) contacts.set(row.jobId,row)
    const stats={...result.recruiterStats}
    for (const key of ['processed','needsReview','notFound','portalOnly','failedAttempts','jobsWithEmail','groqTokens']) stats[key]+=data.recruiterStats[key]
    stats.deferredCompanies=data.recruiterStats.deferredCompanies
    stats.remainingMs=data.recruiterStats.remainingMs
    const recruiterContacts=[...contacts.values()]
    stats.publishedEmails=new Set(recruiterContacts.filter(c=>c.status.startsWith('published_')).map(c=>c.email.toLowerCase())).size
    setContinued({...result,recruiterContacts,recruiterStats:stats,verifiedJobs:result.verifiedJobs.map(job=>
      contacts.has(job.jobId) && job.recruiterDecision?.eligible ? {...job,recruiterDecision:{...job.recruiterDecision,reasons:[]}} : job)})
  }
  const stats = result?.researchStats ?? events.findLast(event => event.stats)?.stats ?? {}
  const metrics = [
    ['Total URLs discovered', stats.resultsFetched], ['Unique opportunities', stats.uniqueUrls],
    ['Queries executed', stats.queriesExecuted], ['Sources searched', stats.sourcesSearched?.length],
    ['Execution time', result?.durationMs != null ? (result.durationMs / 1000).toFixed(1) + 's' : '—'],
  ]
  if (boards) return <>
    <div className="mx-auto max-w-[1120px] px-5 pt-6"><button className={button} onClick={() => setBoards(false)}>Back to research</button></div>
    <Results search={search}/>
  </>
  return <main className="mx-auto max-w-[1120px] px-5 py-10 [overflow-wrap:anywhere] sm:px-8">
    <a href="#" className="text-sm text-[#315bb4]">← Edit preferences</a>
    <div className="my-6 flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Job research</h1>
        <p className="mt-2 text-sm text-gray-600">{search.roles.join(', ')} · {search.location} · {search.experience} · {search.workMode} &middot; {search.employmentType === 'Any' ? 'Any employment type' : search.employmentType}</p>
      </div>
      {pending ? <button className={button} onClick={cancel}>Cancel research</button>
        : <button className={button} onClick={() => setBoards(true)}>Search job boards</button>}
    </div>
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl bg-[#f3f7ff] p-4 text-sm text-[#245ed0]">
      {pending && <span className="size-4 animate-spin rounded-full border-2 border-blue-200 border-t-blue-600"/>}
      {error ? <span role="alert">{error}</span> : <span role="status">{pending ? labels[events.at(-1)?.step] || 'Requesting research' : labels.completed}</span>}
      {!pending && (error || !result?.searchResults?.length) && <button className={button} onClick={retry}>Retry research</button>}
    </div>
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {metrics.map(([label, value]) => <div key={label} className={panel}>
        <dt className="text-xs text-gray-600">{label}</dt>
        <dd className="mt-2 text-2xl font-semibold tabular-nums">{value ?? 0}</dd>
      </div>)}
    </dl>
    <Strategies events={events} result={result} pending={pending}/>
    <ExtractionProgress stats={result?.extractionStats ?? events.findLast(e => e.extraction)?.extraction}/>
    <VerificationProgress stats={result?.verificationStats ?? events.findLast(e => e.verification)?.verification}/>
    {result?.executionLogs?.some(e=>e.step==='recruiterResearch' && e.event==='failed')
      ? <p role="alert">Recruiter research could not finish. Job results are still available.</p>
      : <RecruiterProgress stats={result?.recruiterStats ?? events.findLast(e=>e.recruiter)?.recruiter}/>}
    <ResumeResearch result={result} onComplete={onComplete}/>
    <Activity events={events} result={result} stats={stats}/>
    <DraftProgress stats={result?.draftStats || events.findLast(e=>e.draftStats)?.draftStats}/>
    {result?.success && <Drafts key={result.executionId} result={result} preview={preview}><ResearchLists result={result} List={Candidates}/></Drafts>}
  </main>
}
