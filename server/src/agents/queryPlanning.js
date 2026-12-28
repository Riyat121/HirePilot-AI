import { generateGroq } from '../services/groqService.js'
import { planningPrompt } from '../prompts/queryPlanning.js'
import { queryPlan, suggestionSchema, planningStatus } from '../state/queryPlan.js'
import { planningSlots } from '../tools/queryStrategies.js'
import { AppError } from '../utils/AppError.js'

// Only canonical, public skill labels cross the model boundary. No free-form
// résumé field (including arbitrary text in technicalSkills) enters the prompt.
const vocabulary = [
  'JavaScript', 'TypeScript', 'React', 'Angular', 'Vue', 'HTML', 'CSS', 'Java', 'Python', 'Go',
  'Node.js', 'SQL', 'PostgreSQL', 'MongoDB', 'AWS', 'Docker', 'Git', 'C++', 'C#', 'Figma',
  'UX Research', 'Prototyping', 'Wireframing', 'User Research', 'Interaction Design',
  'Excel', 'Power BI', 'Tableau', 'Data Analysis', 'Statistics', 'Pandas', 'R', 'Machine Learning',
  'Communication', 'Project Management', 'Recruitment', 'Customer Service', 'Salesforce',
  'Accounting', 'Bookkeeping', 'Financial Analysis', 'SAP', 'SEO', 'Content Writing',
  'Digital Marketing', 'Social Media', 'Sales', 'Negotiation', 'CRM', 'Copywriting',
]
const key = value => value.toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu, ' ').trim()
const fingerprint = value => [...new Set(key(value).split(' '))].sort().join(' ')

function safePhrase(text, profile) {
  if (!/^[\p{L}][\p{L}\p{M}\d +#&./()-]*$/u.test(text) ||
      /\d{4}|www\.|https?|\.(?:com|org|net|in|io)\b|(?:\D*\d){6}/i.test(text)) return false
  const normalized = ' ' + key(text) + ' '
  const personal = [profile.fullName, ...(profile.fullName?.split(/\s+/) ?? []), profile.email?.split('@')[0], profile.githubUrl?.split('/').pop(),
    profile.linkedinUrl?.split('/').pop()]
  return !personal.some(value => value && key(value).length > 1 && normalized.includes(' ' + key(value) + ' '))
}

export function prepare({ jobPreferences, resumeAnalysis }) {
  const roles = [...new Map(jobPreferences.roles.map(role => [key(role), role.trim()])).values()]
  if (roles.some(role => !safePhrase(role, resumeAnalysis))) throw new AppError('Unsafe job role.', 422)
  const labels = new Set((resumeAnalysis.technicalSkills ?? []).map(key))
  const skills = vocabulary.filter(skill => labels.has(key(skill)) && safePhrase(skill, resumeAnalysis))
  return { preferences: { ...jobPreferences, roles }, skills }
}

const conflicting = /\b(remote|hybrid|onsite|on site|work from home|wfh|junior|jr|senior|sr|mid|entry|fresher|lead|principal|intern|managerial|years?|india|usa|uk|london|bangalore|bengaluru|delhi|pune|mumbai|chennai|hyderabad|new york|san francisco)\b/i

function usable(item, slot, profile, seen) {
  if (!item || item.priority < 1 || item.priority > 5) return false
  const phrase = item.focus.trim()
  const signature = fingerprint(phrase)
  if (!signature || phrase.length > 70 || phrase.split(/\s+/).length > 6 ||
      !safePhrase(phrase, profile) || conflicting.test(key(phrase)) ||
      /\b(?:OR|AND|NOT)\b/.test(phrase) || seen.has(signature) ||
      key(phrase).includes(key(slot.jobRole)) || signature === fingerprint(slot.terms)) return false
  seen.add(signature)
  return true
}

function alternativeTitle(role) {
  const equivalents = {
    developer: 'Engineer', engineer: 'Developer', designer: 'Design Specialist',
    analyst: 'Analysis Specialist', recruiter: 'Talent Acquisition Specialist',
    writer: 'Copywriter', coordinator: 'Associate', representative: 'Associate',
    specialist: 'Associate', accountant: 'Accounting Specialist',
  }
  const last = role.split(/\s+/).at(-1)
  const alias = equivalents[last.toLowerCase()]
  return typeof alias === 'string' ? role.slice(0, -last.length) + alias : null
}

function render(slot, item, skills, round) {
  const { strategy, jobRole, intent, targetSource, constraints, terms } = slot
  let title = '"' + jobRole + '"'
  let phrase = item?.focus.trim() || ''
  if (strategy === 'alternative_title') {
    phrase ||= alternativeTitle(jobRole)
    title = phrase ? '(' + title + ' OR "' + phrase + '")' : jobRole
    phrase = ''
  }
  if (strategy === 'skills') {
    if (!phrase) phrase = skills[0] || 'competencies'
  }
  if (round && strategy !== 'alternative_title') title = jobRole
  const variation = round === 1 ? 'recruitment' : round === 2 ? 'vacancies' : ''
  const targeted = ['greenhouse','lever','ashby','careers','application_email','apply_email','apply_instructions','announcements'].includes(strategy)
  const query = [title, constraints, terms, targeted ? '' : phrase, variation].filter(Boolean).join(' ').replace(/\s+/g, ' ')
  return { query, strategy, targetSource, jobRole, intent, priority: targeted ? 1 : item ? Number(item.priority) : slot.priority }
}

export async function planQueries(state, { generate = generateGroq, signal, today = new Date() } = {}) {
  const start = performance.now()
  const { preferences, skills } = prepare(state)
  const slots = planningSlots(preferences, today)
  const round = state.researchStats?.rounds ?? 0
  const schema = suggestionSchema(slots)
  let candidates = []
  let groqTokens = 0
  let attempts = 0
  // The Groq service already bounds transport retries. Only regenerate malformed plans once.
  for (let i = 0; i < 2; i++) {
    attempts++
    try {
      const response = await generate({
        onUsage: usage => { groqTokens += usage.totalTokens || 0 },
        signal, systemPrompt: planningPrompt, temperature: 0.35 + round * 0.15, maxTokens: 3000, schema,
        userPrompt: JSON.stringify({
          preferences, skills,
          ...(round && { instruction: 'Use new synonyms and different industries. Avoid prior terms.',
            priorQueries: state.searchQueries.map(item => item.query) }),
          slots: Object.fromEntries(slots.map(({ strategy, jobRole }, i) => [
            'slot' + i, { role: jobRole, focusType: strategy === 'alternative_title' ? 'equivalent title' :
              strategy === 'skills' ? 'skill' : ['specialization', 'industry', 'work activity', 'domain'][i % 4] },
          ])),
        }),
      })
      const queries = schema.parse(response.output)
      const seen = new Set()
      const next = slots.map((slot, index) => usable(queries['slot' + index], slot, state.resumeAnalysis, seen) ? queries['slot' + index] : null)
      if (next.filter(Boolean).length > candidates.filter(Boolean).length) candidates = next
      if (candidates.filter(Boolean).length >= 15) break
    } catch (error) {
      signal?.throwIfAborted()
      if (error.statusCode !== 502 && error.name !== 'ZodError') break
    }
  }

  const seen = new Set((state.searchQueries ?? []).map(item => fingerprint(item.query)))
  let generated = 0
  const plan = []
  for (const [index, slot] of slots.entries()) {
    let item = candidates[index]
    let entry = render(slot, item, skills, round)
    if (seen.has(fingerprint(entry.query))) {
      item = null
      entry = render(slot, null, skills, round)
    }
    if (seen.has(fingerprint(entry.query))) continue
    seen.add(fingerprint(entry.query))
    if (item) generated++
    plan.push(entry)
  }
  const searchQueries = queryPlan.parse(plan.sort((a, b) => a.priority - b.priority))
  const agentStatus = planningStatus.parse({
    status: !generated ? 'fallback' : generated === plan.length ? 'completed' : 'partial',
    durationMs: Math.round(performance.now() - start), generated, fallback: plan.length - generated, attempts,
  })
  return { searchQueries, agentStatus, planningTokens: (state.planningTokens || 0) + groqTokens }
}
