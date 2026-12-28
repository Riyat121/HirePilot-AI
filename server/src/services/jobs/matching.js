import { employment } from '../../tools/employment.js'
const india = /\b(india|bengaluru|bangalore|gurugram|gurgaon|hyderabad|pune|mumbai|delhi|noida|chennai|kolkata|ahmedabad|kochi|karnataka|maharashtra|telangana|tamil nadu|haryana)\b/i
export const skills = ['JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'Go', 'React', 'Angular', 'Node.js', 'SQL', 'PostgreSQL', 'MongoDB', 'AWS', 'Azure', 'GCP', 'Kubernetes', 'Docker', 'Linux', 'Figma', 'Excel', 'Power BI', 'Tableau', 'Salesforce', 'SAP', 'SEO', 'CRM', 'Project Management', 'Data Analysis', 'Machine Learning']
const words = value => value.toLowerCase().replace(/bengaluru/g, 'bangalore').replace(/\b(front|back|full)[ -](end|stack)\b/g, '$1$2').replace(/[^a-z0-9+#]+/g, ' ').trim()
const date = value => value && Number.isFinite(new Date(value).getTime()) ? new Date(value) : null

const frontendRole = /^(?:junior |jr |senior |sr |lead )?frontend (?:developer|engineer)$/

export function matchesTitle(title, roles) {
  const normalized = words(title)
  const tokens = new Set(normalized.split(' '))
  return roles.some(role => {
    const requested = words(role)
    if (requested === 'software developer' || requested === 'software engineer') {
      if (/\b(qa|test|testing|sdet|manager|director|sales|recruiter)\b/.test(normalized)) return false
      if (/^(?:junior|jr|trainee) developer$/.test(normalized) || /\bsde[ ]?1\b/.test(normalized)) return true
      return /\b(?:software(?: development)?|frontend|backend|fullstack|mobile|web|application) (?:developer|engineer)\b|\bsde\b/.test(normalized)
    }
    if (requested.split(' ').every(word => tokens.has(word))) return true
    if (!frontendRole.test(requested)) return false
    const qualifier = requested.split(' frontend ')[0]
    if (requested.includes(' frontend ') && !tokens.has(qualifier)) return false
    if (/\b(?:test|qa|fullstack|react native|manager|designer)\b/.test(normalized)) return false
    return /\bfrontend\b/.test(normalized) && /\b(developer|engineer|sde)\b/.test(normalized) ||
      /\b(?:react(?: js)?|ui) (?:developer|engineer)\b/.test(normalized)
  })
}

export function matchesLocation(raw, requested) {
  const location = words(raw.location || '')
  if (requested === 'Remote') return true
  if (requested === 'India') {
    if (!raw.country && /^(remote|worldwide|global|anywhere)?$/.test(location) &&
        raw.title.split(/\b(?:in|location:)\s+/i).slice(1).some(part => india.test(part.split(/[,|]/)[0]))) return true
    if (/^(in|ind|india)$/i.test(raw.country) || india.test(location) ||
        /\b(bharat|coimbatore|jaipur|chandigarh|indore|trivandrum|bhubaneswar|vadodara|mysore|mohali|goa|kerala|uttar pradesh|gujarat|andhra pradesh|blr|hyd|mum)\b/.test(location) ||
        /\bindia\b/i.test(raw.title) || /^(in|ind)$/.test(location)) return true
    if (raw.country) return false
  } else {
    const city = words(requested.split(',')[0])
    if ((' ' + location + ' ').includes(' ' + city + ' ')) return true
    if (city === 'new york' && /\bnyc\b/.test(location)) return true
    if (city === 'san francisco' && /\bsf\b/.test(location)) return true
  }
  if (!location || /^(remote|worldwide|global|anywhere|apac|remote apac|asia)$/.test(location)) return null
  return false
}

export function mode(value) {
  if (/\bhybrid\b/i.test(value)) return 'Hybrid'
  if (/\bon[ -]?site\b|\bin[ -]office\b|work from office|\bwfo\b|not remote|no remote/i.test(value)) return 'On-site'
  if (/\bremote\b|\bwork[ -]from[ -]home\b|\bwfh\b/i.test(value)) return 'Remote'
  return null
}

export function level(title, years) {
  if (/\b(lead|principal|staff|director|head of)\b/i.test(title)) return 'Lead / Principal'
  if (/\b(senior|sr|iii|sde[ -]?3)\b/i.test(title)) return 'Senior level'
  if (/\b(mid[ -]?level|intermediate|ii|sde[ -]?2|engineer 2)\b/i.test(title)) return 'Mid level'
  if (years != null && years >= 2) return years >= 5 ? 'Senior level' : 'Mid level'
  if (years != null || /\b(junior|jr|intern(ship)?|graduate|entry[ -]level|freshers?|trainee|associate software (?:developer|engineer)|sde[ -]?(?:1|i)|engineer (?:i|1))\b/i.test(title)) return 'Entry level'
  return null
}

export function matchJob(raw, source, prefs, now, reject) {
  const { company, title, url } = raw
  const link = URL.parse(url)
  if (![company, title].every(value => typeof value === 'string' && value.trim()) ||
      !link || !['https:', 'http:'].includes(link.protocol) || link.username || link.password) return reject('invalid')
  const expiresAt = date(raw.expiresAt)
  const postedAt = date(raw.postedAt)
  if (raw.listed === false || (expiresAt && expiresAt <= now) || (postedAt && postedAt > now)) return reject('inactive')
  if (!matchesTitle(title, prefs.roles)) return reject('title')
  const missing = []
  const type = employment(raw)
  if (prefs.employmentType && prefs.employmentType !== 'Any') {
    if (type && type !== prefs.employmentType) return reject('employment')
    if (!type) missing.push('employment type')
  } else if (type === 'Internship') missing.push('internship preference')
  const places = prefs.locations.filter(place => place !== 'Remote').map(place => matchesLocation(raw, place))
  const locationMatch = places.includes(true) ? true : places.includes(null) ? null : false
  const location = raw.location?.trim() || 'Location unknown'
  const description = (raw.description || '').trim()
  const workMode = mode(raw.workMode) || mode(location + ' ' + title) ||
    mode(description.match(/\b(?:work mode|workplace type|location|work model|work arrangement)\s*[:\-]\s*(?:fully )?(remote|hybrid|on[ -]?site|wfh|work from home|wfo)/i)?.[1]) ||
    mode(description.match(/\b(?:fully remote|100% remote|remote (?:role|position|job)|work from home|hybrid (?:role|position)|on[ -]?site (?:role|position))\b/i)?.[0])
  const remoteLocation = prefs.locations.includes('Remote')
  if (locationMatch === false && !(remoteLocation && (!workMode || workMode === 'Remote'))) return reject('location')
  if (locationMatch === null && !(remoteLocation && workMode === 'Remote')) missing.push('location')
  if (!prefs.workModes.includes('Flexible') || locationMatch === false) {
    if (workMode && !prefs.workModes.includes('Flexible') && !prefs.workModes.includes(workMode)) return reject('mode')
    if (!workMode) missing.push('work mode')
  }
  const required = description.match(/\b(\d{1,2})(?:\s*(?:-|\u2013|to)\s*\d{1,2})?\+?\s*(?:years?|yrs?)\b(?:\s+of)?(?:\s+[\w-]+){0,4}\s+experience\b/i) ||
    description.match(/\b(\d{1,2})(?:\s*(?:-|\u2013|to)\s*\d{1,2})?\+?\s*(?:years?|yrs?)\s+(?:in|building|developing|working)\b/i)
  const seniority = level(title, required && Number(required[1]))
  if (prefs.experience !== 'Any') {
    if (seniority && seniority !== prefs.experience) return reject('experience')
    if (!seniority) missing.push('experience')
  }
  const text = ' ' + words(description) + ' '
  const requiredSkills = skills.filter(skill => text.includes(' ' + words(skill) + ' ') && (skill !== 'Go' || description.includes(' Go ')))
  const salary = raw.salary || description.match(/(?:₹|INR|USD|\$|£)\s*[\d,]+(?:\.\d+)?[kK]?\s*(?:-|–|to)\s*(?:₹|INR|USD|\$|£)?\s*[\d,]+(?:\.\d+)?[kK]?(?:\s*(?:LPA|lakhs?))?/i)?.[0]
  return {
    missing, title: title.trim(), company: company.trim(), location, workMode, description,
    experience: required?.[0].replace(/\s+(in|building|developing|working)$/i, '') || seniority,
    requiredSkills, salary: typeof salary === 'string' ? salary : null,
    postedAt, expiresAt, url, source,
  }
}

export function rankJobs(jobs, now) {
  const recent = job => job.postedAt && now - job.postedAt <= 7 * 86400000 ? 1 : 0
  const score = job => recent(job) * 4 + Number(!!job.workMode) + Number(!!job.experience)
  jobs.sort((a, b) => Number(!!a.missing.length) - Number(!!b.missing.length) || score(b) - score(a) || b.postedAt - a.postedAt)
  const urls = new Set()
  const identities = new Set()
  return jobs.filter(job => {
    const url = new URL(job.url)
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|gh_src|source$)/i.test(key)) url.searchParams.delete(key)
    }
    const identity = [job.company, job.title, job.location.split(',')[0]].map(words).join('|')
    if (urls.has(url.href) || identities.has(identity)) return false
    urls.add(url.href)
    identities.add(identity)
    return true
  })
}
