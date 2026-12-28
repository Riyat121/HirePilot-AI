// Source restrictions are added locally and never taken from model output.
const strategies = [
  ['direct', 'Web', 'Find active vacancies', 'job openings', 1],
  ['alternative_title', 'Web', 'Find equivalent job titles', 'hiring', 1],
  ['skills', 'Web', 'Find skill-based hiring', 'skills required', 2],
  ['experience', 'Web', 'Find positions at the requested level', 'qualifications vacancy', 2],
  ['location', 'Web', 'Find local employers', 'local companies hiring', 2],
  ['linkedin', 'LinkedIn', 'Find public hiring posts', 'site:linkedin.com/posts "hiring"', 1],
  ['startup', 'Startups', 'Find startup vacancies', 'startup hiring', 2],
  ['careers', 'Company careers', 'Find employer career pages', 'inurl:careers "apply"', 1],
  ['greenhouse', 'Greenhouse', 'Find Greenhouse applications', 'site:job-boards.greenhouse.io inurl:jobs', 1],
  ['lever', 'Lever', 'Find Lever applications', 'site:jobs.lever.co', 1],
  ['ashby', 'Ashby', 'Find Ashby applications', 'site:jobs.ashbyhq.com', 1],
  ['application_email', 'Public posts', 'Find public instructions to apply by email', '"send your resume to" hiring', 2],
  ['recent', 'Web', 'Find recent hiring announcements', '"now hiring"', 1],
  ['linkedin_recruitment', 'LinkedIn', 'Find public calls for applications', 'site:linkedin.com/posts "share your CV"', 2],
  ['job_board', 'Job boards', 'Find public job board listings', 'intitle:jobs "apply now"', 3],
  ['apply_email', 'Public posts', 'Find explicit application addresses', '"send your CV to" "hiring"', 1],
  ['apply_instructions', 'Company careers', 'Find employer application instructions', '"apply by email" careers', 1],
  ['team', 'Company careers', 'Find employers growing a team', '"join our team" vacancies', 3],
  ['startup_board', 'Wellfound', 'Find early-stage hiring teams', 'site:wellfound.com/jobs', 3],
  ['announcements', 'Public posts', 'Find new positions announced publicly', '"email your CV" "apply"', 2],
]

export function planningSlots(prefs, today) {
  const { roles, locations, workModes } = prefs
  const remote = locations.includes('Remote') || workModes.includes('Remote')
  const places = locations.filter(place => place !== 'Remote')
  const modes = locations.length === 1 && locations[0] === 'Remote' ? ['Remote'] : workModes
  const templates = [...strategies]
  if (remote) templates.push(['remote', 'Web', 'Find explicitly remote vacancies', '"work from home" hiring', 1])
  const after = new Date(today.getTime() - 7 * 86400000).toISOString().slice(0, 10)
  return Array.from({ length: Math.max(templates.length, roles.length) }, (_, i) => {
    const [strategy, targetSource, intent, terms, priority] = templates[i % templates.length]
    const rotation = roles.length === 1 || i < Math.max(places.length, modes.length) ? i : i + Math.floor(i / roles.length)
    const place = places.length ? places[rotation % places.length] : ''
    const mode = strategy === 'remote' ? 'Remote' : modes[rotation % modes.length]
    const constraints = [prefs.experience, place, mode === 'Flexible' ? '' : mode, prefs.employmentType !== 'Any' && prefs.employmentType].filter(Boolean).join(' ')
    return {
      strategy, targetSource, intent, priority, constraints, jobRole: roles[i % roles.length],
      terms: strategy === 'recent' ? terms + ' after:' + after : terms,
    }
  })
}
