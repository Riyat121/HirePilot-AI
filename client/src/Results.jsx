import { base } from './apiBase.js'
import { useEffect, useState } from 'react'

const pageSize = 8
const recent = job => job.postedAt && Date.now() - Date.parse(job.postedAt) <= 7 * 86400000
const button = 'rounded-lg border border-[#dedfe4] bg-white px-4 py-2 text-sm text-[#315bb4] hover:bg-[#f5f8ff] disabled:cursor-default disabled:opacity-40'

function JobCard({ job }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <article className="flex min-w-0 flex-col rounded-2xl border border-[#e5e6e9] bg-white p-5 shadow-[0_4px_14px_rgba(22,25,35,.025)] sm:p-6">
      <div className="flex items-center gap-3 text-sm">
        <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#eef4ff] font-semibold text-[#245ed0]">{job.company.slice(0, 2).toUpperCase()}</span>
        <span className="min-w-0 flex-1 break-words font-medium">{job.company}</span>
        <span className="text-xs text-[#696c75]">{job.source}</span>
      </div>
      <h2 className="mt-5 text-xl font-semibold tracking-tight">{job.title}</h2>
      <p className="mt-1 text-sm text-[#61656f]">{job.location} · {job.workMode || 'Work mode unspecified'}</p>
      <p className="mt-1 text-sm text-[#61656f]">{job.experience || 'Experience unspecified'}</p>
      {!!job.missing?.length && <p className="mt-2 text-xs text-amber-800">Verify before applying - Unknown {job.missing.join(', ')}</p>}
      {job.salary && <p className="mt-2 text-sm font-medium">{job.salary}</p>}
      {job.requiredSkills.length > 0 && <div aria-label="Skills mentioned" className="mt-4 flex flex-wrap gap-1.5">
        {job.requiredSkills.slice(0, expanded ? undefined : 5).map(skill => <span key={skill} className="rounded-md bg-[#f1f4fa] px-2 py-1 text-xs text-[#3d4e70]">{skill}</span>)}
      </div>}
      {job.description && <div className="mt-4 mb-5 text-sm leading-6 text-[#5f626a]">
        <p className={expanded ? 'whitespace-pre-line break-words' : 'line-clamp-3'}>{job.description}</p>
        <button type="button" className="mt-1 text-[#245ed0]" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? 'Show less' : 'View details'}</button>
      </div>}
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-[#ececef] pt-4">
        <span className={recent(job) ? 'text-xs text-[#34704a]' : 'text-xs text-[#696c75]'}>
          {job.postedAt ? 'Posted ' + new Date(job.postedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date unavailable'}
        </span>
        <a href={job.url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-[#245ed0] px-4 py-2 text-sm font-medium text-white hover:bg-[#1d53ba]">{job.missing?.length ? 'View Source' : 'Apply now'} ↗</a>
      </footer>
    </article>
  )
}

export default function Results({ search }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState('')
  const [source, setSource] = useState('')
  const [mode, setMode] = useState('')
  const [includeUnknown, setIncludeUnknown] = useState(false)
  const [fresh, setFresh] = useState(false)

  useEffect(() => {
    const controller = new AbortController()
    async function discover() {
      try {
        const response = await fetch(base + '/api/jobs/discover', {
          credentials:'include',method: 'POST', headers: { 'X-HirePilot':'1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ resumeId: search.id }),
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
        })
        const result = await response.json()
        if (!response.ok || !result.success) setError(result.message || 'Discovery failed.')
        else setData(result)
      } catch {
        if (!controller.signal.aborted) setError('Could not reach job discovery. Please try again.')
      }
    }
    const timer = setTimeout(discover, 0)
    return () => { clearTimeout(timer); controller.abort() }
  }, [search.id, attempt])

  const jobs = data?.jobs || []
  const unknown = jobs.filter(job => job.missing?.length).length
  const eligible = includeUnknown ? jobs : jobs.filter(job => !job.missing?.length)
  const filtered = eligible.filter(job =>
    (!source || source === job.source) && (!mode || mode === job.workMode) && (!fresh || recent(job)) &&
    [job.title, job.company, job.location, ...job.requiredSkills].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  const pages = Math.ceil(filtered.length / pageSize)
  const reset = () => { setQuery(''); setSource(''); setMode(''); setFresh(false); setPage(1) }
  const retry = () => { reset(); setError(''); setData(null); setAttempt(n => n + 1) }
  const navigate = n => { setPage(n); window.scrollTo(0, 0) }

  return (
    <main className="mx-auto max-w-[1120px] px-5 pt-9 pb-16 sm:px-8">
      <a href="#" className="text-sm text-[#315bb4]">← Edit preferences</a>
      <h1 className="mt-6 text-4xl font-semibold tracking-tight">Job board listings</h1>
      <p className="mt-2 text-sm text-[#696c75]">{search.roles.join(', ')} · {search.location} · {search.experience} · {search.workMode} &middot; {search.employmentType === 'Any' ? 'Any employment type' : search.employmentType}</p>
      {error ? <div role="alert" className="mt-10 text-center"><p className="mb-4">{error}</p><button className={button} onClick={retry}>Retry discovery</button></div>
        : !data ? <div role="status" className="py-24 text-center">
          <div className="mx-auto mb-5 size-8 rounded-full border-2 border-[#dde7ff] border-t-[#245ed0] motion-safe:animate-spin" />
          Discovering jobs...<p className="mt-2 text-sm text-[#696c75]">Your resume has been analyzed. Checking live job boards.</p>
        </div> : <>
          {!!data.disabled?.length && <p className="mt-4 text-xs text-[#696c75]">Not configured - {data.disabled.join(', ')}</p>}
          {!!data.unavailable.length && <p className="mt-5 text-sm text-amber-800">Some feeds were unavailable ({data.unavailable.join(', ')}). <button className="underline" onClick={retry}>Retry</button></p>}
          <div className="mt-7 grid items-center gap-3 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_auto]" onChange={() => setPage(1)}>
            <input className="field" type="search" aria-label="Filter jobs" placeholder="Search title, company, city or skill" value={query} onChange={e => setQuery(e.target.value)} />
            <select aria-label="Source" className="field" value={source} onChange={e => setSource(e.target.value)}>
              <option value="">All sources</option>{[...new Set(jobs.map(j => j.source))].map(s => <option key={s}>{s}</option>)}
            </select>
            <select aria-label="Work mode" className="field" value={mode} onChange={e => setMode(e.target.value)}>
              <option value="">All work modes</option>{['Remote', 'Hybrid', 'On-site'].map(s => <option key={s}>{s}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={fresh} onChange={e => setFresh(e.target.checked)} />Last 7 days</label>
          </div>
          {!!unknown && <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={includeUnknown} onChange={e => { setIncludeUnknown(e.target.checked); setPage(1) }} />
            Include {unknown} {unknown === 1 ? 'listing' : 'listings'} with unverified preferences
          </label>}
          <p role="status" className="my-5 text-sm text-[#696c75]">{filtered.length} {filtered.length === 1 ? 'job' : 'jobs'} · Recent postings first</p>
          {!filtered.length && <div className="rounded-2xl border border-[#e5e6e9] bg-white p-10 text-center">
            <h2 className="mb-3 text-lg font-semibold">{eligible.length ? 'No jobs match these filters' : data.unavailable.length ? 'No confirmed matches on the responding feeds' : 'No confirmed matches on the configured boards'}</h2>
            {eligible.length ? <button onClick={reset} className={button}>Clear filters</button> : <a className="text-[#245ed0]" href="#">Try another role or location</a>}
          </div>}
          <div className="grid items-start gap-5 md:grid-cols-2">
            {filtered.slice((page - 1) * pageSize, page * pageSize).map(job => <JobCard key={job.url} job={job} />)}
          </div>
          {pages > 1 && <nav className="mt-8 flex items-center justify-center gap-4 text-sm">
            <button className={button} disabled={page === 1} onClick={() => navigate(page - 1)}>Previous</button>
            {page} / {pages}
            <button className={button} disabled={page === pages} onClick={() => navigate(page + 1)}>Next</button>
          </nav>}
        </>}
    </main>
  )
}
