// Remove attribution only. Job IDs can live in the path, query string or hash router.
const tracking = /^(utm_.+|gclid|fbclid|msclkid|dclid|mc_cid|mc_eid|gh_src|lever-source|lever-origin|trk|trackingid|refid)$/i

export function normalizeUrl(input) {
  const url = typeof input === 'string' && URL.parse(input)
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null
  for (const key of [...url.searchParams.keys()]) {
    if (tracking.test(key)) url.searchParams.delete(key)
  }
  url.searchParams.sort()
  if (/^#(?:apply|main|content|top|description|overview|details|:~:text=.*)$/i.test(url.hash)) url.hash = ''
  url.pathname = url.pathname.replace(/\/+$/, '') || '/'
  return url.href
}

export function urlIdentity(href) {
  const url = new URL(href)
  const host = url.hostname.replace(/^www\./, '')
  if (host === 'linkedin.com') {
    const id = url.searchParams.get('currentJobId') || url.pathname.match(/^\/jobs\/view\/(?:.*-)?(\d+)$/)?.[1]
    if (id && /^\d+$/.test(id)) return host + '/jobs/view/' + id
  }
  return host + (url.port ? ':' + url.port : '') + url.pathname + url.search + url.hash
}

const irrelevant = /\b(tutorials?|bootcamps?|courses?|certification training|interview (questions?|tips|prep\w*|guide)|salary (guide|report|survey|calculator|range)|average salary|salary in|salaries in|resume (templates?|examples?|builder)|roadmap|how to (become|learn)|career advice)\b/i
const hiring = /\b(jobs?|hiring|careers?|opportunit(?:y|ies)|openings?|positions?|vacanc(?:y|ies)|apply|recruit(?:ing|ment)|join our team|internships?|we.re looking for)\b/i
const jobHost = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|naukri\.com|indeed\.com|wellfound\.com|foundit\.in|instahyre\.com|internshala\.com)$/

const indianPlace = /\b(india|bengaluru|bangalore|chennai|pune|hyderabad|delhi|mumbai|kolkata|gurugram|gurgaon|noida)\b/i
const otherMarket = /\b(london|united kingdom|uk|united states|usa|new york|san francisco|canada|toronto|australia|sydney|germany|berlin|pakistan|bangladesh|philippines|singapore|dubai|nigeria|south africa)\b/i

export function candidate(result, plan) {
  const url = normalizeUrl(result.url)
  if (!url || !result.title?.trim()) return null
  const { hostname, pathname } = new URL(url)
  const path = pathname.replace(/[-_]/g, ' ')
  const title = result.title.trim()
  const description = result.description || ''
  if (/\bindia\b/i.test(plan.query) && !indianPlace.test(title) &&
    (otherMarket.test(title) || /^(uk|au|ca|us)\.indeed\.com$/i.test(hostname))) return null
  const site = plan.query.match(/\bsite:([\w.-]+)/i)?.[1]
  if (site && hostname !== site && !hostname.endsWith('.' + site)) return null
  if (/\bentry level\b/i.test(plan.query) && /\b(senior|sr|principal|staff engineer)\b/i.test(title)) return null
  if (/\bremote\b/i.test(plan.query) && /\b(on[ -]?site only|hybrid only|no remote)\b/i.test(title)) return null
  if (irrelevant.test(title) || /\/(tutorials?|courses?|salaries|interview-questions|learn|training)(?:\/|$)/i.test(pathname)) return null
  if (!jobHost.test(hostname) && !hiring.test([title, path, description].join(' '))) return null
  const text = (title + ' ' + path + ' ' + description).toLowerCase().replace(/front[ -]end/g, 'frontend')
  const terms = plan.jobRole.toLowerCase().replace(/front[ -]end/g, 'frontend').split(/\s+/)
  if (terms.includes('frontend')) terms.push('react', 'angular', 'vue.js', 'ui developer')
  if (terms.includes('software')) terms.push('sde', 'full stack', 'fullstack')
  const focus = terms.filter(word => !/^(developer|engineer|senior|junior|associate|manager|specialist)$/.test(word))
  if (!(focus.length ? focus : terms).some(word => text.includes(word))) return null
  return {
    title, url, description, sourceDomain: hostname, engine: result.engine,
    publishedDate: result.publishedDate ?? null, query: plan.query, strategy: plan.strategy,
    jobRole: plan.jobRole, verified: false,
  }
}
