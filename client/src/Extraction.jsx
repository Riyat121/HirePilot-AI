import { useState } from 'react'

const labels = {
  company: 'Company', companyDomain:'Published company domain', location: 'Location', workMode: 'Work mode', experience: 'Experience',
  salary: 'Salary', employmentType: 'Employment', requiredSkills: 'Skills', responsibilities: 'Responsibilities',
  postedDate: 'Posted', deadline: 'Deadline', recruitmentEmail: 'Recruitment email',
  companyWebsite: 'Company website', applicationUrl: 'Application link',
}

export function ExtractionProgress({ stats }) {
  if (!stats) return null
  const metrics = [
    ['Pages processed', stats.pagesProcessed], ['Jobs extracted', stats.jobsExtracted],
    ['Pages blocked', stats.pagesBlocked], ['Extraction failures', stats.failures],
    ['Recruitment emails', stats.recruitmentEmails],
  ]
  return <section className="mt-4 rounded-2xl border border-blue-100 bg-blue-50/50 p-5">
    <h2 className="mb-4 font-medium text-[#245ed0]">Website extraction</h2>
    <dl className="grid grid-cols-2 gap-4 md:grid-cols-5">
      {metrics.map(([label,count]) => <div key={label}>
        <dt className="text-xs text-gray-600">{label}</dt>
        <dd className="mt-1 text-xl font-semibold tabular-nums">{count}</dd>
      </div>)}
    </dl>
    {stats.reasons && <details className="mt-4 text-sm text-gray-600">
      <summary className="cursor-pointer">Extraction details</summary>
      <p className="my-2">{stats.skipped} skipped · {stats.cacheHits} cached · {stats.groqTokens} Groq tokens</p>
      {Object.entries(stats.reasons).map(([reason,count]) => <p key={reason}>{reason.replaceAll('_',' ')} · {count}</p>)}
    </details>}
  </section>
}

export function JobFacts({ job }) {
  return <>
    <dl className="space-y-2 text-sm">
      {job.detectedEmploymentType && <div><dt>Employment category</dt><dd>{job.detectedEmploymentType}</dd></div>}
      {Object.entries(labels).filter(([key]) => job[key] && !(job.contact && ['applicationUrl','recruitmentEmail'].includes(key))).map(([key,label]) =>
        <div key={key}><dt className="font-medium">{label}</dt>
          <dd className="text-gray-600">{['companyWebsite','applicationUrl'].includes(key)
            ? job.verificationStatus === 'suspicious' ? 'Link withheld for safety' : <a href={job[key]} className="text-[#245ed0] underline" target="_blank" rel="noopener noreferrer">{job[key]}</a>
            : job[key]}</dd>
        </div>)}
    </dl>
    <details className="text-xs text-gray-600">
      <summary className="cursor-pointer text-[#245ed0]">Source evidence</summary>
      {Object.entries(job.evidence).map(([key,{ method, excerpt, url }]) =>
        <p key={key} className="mt-2"><strong>{labels[key] || key} · {method}</strong> {excerpt} {url && <a className="underline" href={url} target="_blank" rel="noopener noreferrer">Official evidence</a>}</p>)}
    </details>
  </>
}

export const groups = {
  matched: 'Matched Jobs', needs_review: 'Needs Review', rejected: 'Rejected', expired: 'Expired', suspicious: 'Suspicious',
}

export function VerificationProgress({ stats }) {
  if (!stats) return null
  return <div className="my-4 text-sm text-gray-600">
    Checked {stats.processed} of {stats.total} · {stats.duplicates} duplicates · {stats.groqTokens} verification tokens
    <p className="mt-1">Scores reflect candidate fit. Check the source for current availability.</p>
  </div>
}

export function VerificationDetails({ job }) {
  return <>
    <ul className="list-disc pl-5 text-sm text-gray-700">{job.verificationReasons.map(reason=><li key={reason}>{reason}</li>)}</ul>
    {job.recruiterDecision?.reasons.length>0 && <p className="text-xs text-gray-600">Recruiter research skipped &middot; {job.recruiterDecision.reasons.join(', ')}</p>}
    <details className="rounded-xl bg-blue-50/60 p-3 text-sm text-gray-700">
    <summary className="cursor-pointer font-medium text-[#245ed0]">Match score {job.matchScore}/100 · View score details</summary>
    <p className="mt-3">Eligibility · {job.eligibilityStatus}</p>
    <p>Availability · {job.availability}</p>
    <p className="mt-2">Matching skills · {job.matchingSkills.join(', ') || 'None identified'}</p>
    <p>Missing from resume · {job.missingSkills.join(', ') || 'None identified'}</p>
    <p>Suitability &middot; {job.suitabilityStatus?.replaceAll("_"," ")}</p>
    <p className="text-xs">{Object.entries(job.scoreBreakdown).map(([k,v]) => (k==='workMode' ? 'Work mode' : k) + ' ' + (v ?? 'unknown')).join(' · ')}</p>
  </details></>
}

export function ResearchLists({ result, List }) {
  const [lookups,setLookups] = useState({})
  const jobs = result.verifiedJobs ?? []
  const counts = result.verificationStats?.counts || {}
  const [tab, setTab] = useState(() => Object.keys(groups).find(key => counts[key]) || 'original')
  const original = tab === 'original'
  const contacts = new Map((result.recruiterContacts || []).map(c=>[c.jobId,c]))
  const items = original ? result.searchResults : jobs.filter(job => job.verificationStatus === tab).map(job => ({
    ...job, alternatives:result.reviewContacts?.filter(c=>c.jobId===job.jobId), executionId:result.executionId,
    onLookup:contact=>setLookups(prev=>({...prev,[job.jobId]:contact})),
    contact:lookups[job.jobId] || contacts.get(job.jobId), sourceDomain: new URL(job.sourceUrl).hostname, url: job.sourceUrl, description: job.description || '',
  }))
  return <>
    <div className="mb-4 flex flex-wrap gap-2">
      {Object.entries({...groups,original:'Original candidates'}).map(([key,label]) =>
        <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)}
          className="rounded-lg border border-blue-100 px-4 py-2 text-sm text-[#245ed0] aria-pressed:bg-[#245ed0] aria-pressed:text-white">
          {label} ({key === 'original' ? result.searchResults.length : counts[key] || 0})
        </button>)}
    </div>
    {!jobs.length && !!result.searchResults.length && <p className="mb-4 text-sm text-gray-600">No job details could be extracted. Original sources remain available.</p>}
    {items.length || original ? <List key={tab} items={items}/> : <p className="py-6 text-sm text-gray-600">No jobs in this category.</p>}
  </>
}
