import { readPublic, webUrl } from './access.js'
import { plain } from '../jobs/feed.js'
import { fields } from './parse.js'

// Published endpoints only. Never search a second site by fuzzy company/title.
export function boardEndpoint(href) {
  const {hostname,pathname} = new URL(href)
  const parts = pathname.split('/').filter(Boolean)
  if (!parts.every(s=>/^[a-z0-9_-]+$/i.test(s))) return null
  const [board,id] = parts
  if (/^(job-boards|boards)\.greenhouse\.io$/.test(hostname) && id==='jobs' && /^\d+$/.test(parts[2])) {
    return 'https://boards-api.greenhouse.io/v1/boards/'+board+'/jobs/'+parts[2]
  }
  if (hostname==='jobs.lever.co' && /^[a-f0-9-]{36}$/i.test(id)) {
    return 'https://api.lever.co/v0/postings/'+board+'/'+id+'?mode=json'
  }
  if (hostname==='jobs.ashbyhq.com' && /^[a-f0-9-]{36}$/i.test(id)) {
    return 'https://api.ashbyhq.com/posting-api/job-board/'+board+'?includeCompensation=true'
  }
  return null
}

export async function recover(page, url, signal, record) {
  const job = page.jobs[0]
  if (page.jobs.length > 1 || job && job.company && job.workMode && job.employmentType && job.location && job.description) return
  const source = boardEndpoint(url)
  if (!source) return
  try {
    const response = await readPublic(source,signal,'api')
    const payload = JSON.parse(response.body)
    const id = new URL(url).pathname.split('/').filter(Boolean)[1]
    const data = Array.isArray(payload.jobs) ? payload.jobs.find(j=>j.id===id && j.isListed!==false) : payload
    if (!data || !source.includes('/'+data.id+'?') && !source.endsWith('/'+data.id) && data.id!==id) return
    const target = job || { ...Object.fromEntries(fields.map(k=>[k,null])), sourceUrl:url, evidence:{}, verified:false }
    const title = data.title || data.text
    if (!title || job?.title && title.trim().toLowerCase() !== job.title.trim().toLowerCase()) {
      record.api='api_identity_mismatch'
      return
    }
    const values = {
      title, company:data.company_name, location:data.location?.name || data.categories?.location ||
        (typeof data.location==='string'?data.location:null),
      employmentType:data.employmentType || data.categories?.commitment, workMode:data.workplaceType || (data.isRemote?'Remote':null),
      description:data.descriptionPlain || plain(data.content), postedDate:data.first_published || data.publishedAt,
      deadline:data.application_deadline, applicationUrl:webUrl(data.applyUrl)?.href,
    }
    const recovered = []
    for (const [key,value] of Object.entries(values)) {
      if (target[key] || typeof value!=='string' || !value.trim() || /^(unspecified|unknown)$/i.test(value)) continue
      target[key]=value.trim().slice(0,key==='description'?6000:2048)
      target.evidence[key]={method:'board API',excerpt:target[key].slice(0,220),url:source}
      recovered.push(key)
    }
    if (!job) page.jobs.push(target)
    page.type='individual_job_posting'
    record.api=recovered.length?'api_enriched':'api_no_new_fields'
    record.recovered=recovered
  } catch (error) {
    signal.throwIfAborted()
    record.api=error.blocked?'api_restricted':'api_unavailable'
  }
}
