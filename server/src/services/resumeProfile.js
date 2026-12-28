import { z } from 'zod'

// Some embedded PDF fonts have no usable Unicode mapping for these glyphs.
export function cleanResumeText(text) {
  return text.normalize('NFC')
    .replace(/(?<=\d)[ \t]+\u0015[ \t]+(?=\w)/g, ' - ')
    .replace(/^[ \t]*[\u0088•▪◦][ \t]*/gm, '')
    .replace(/(?<=\p{L})\u001c(?=\p{L})/gu, 'fi')
    .replace(/(?<=\p{Ll})-\r?\n[ \t]*(?=\p{Ll})/gu, '')
}

const field = z.string().trim().nullish().transform(value => value || null)
const many = item => z.array(item).nullish().transform(value => value ?? [])
const list = many(z.string().trim().min(1))
export const profileSchema = z.strictObject({
  fullName: field, email: field, phoneNumber: field,
  technicalSkills: list,
  workExperience: many(z.strictObject({
    company: field, title: field, dates: field, description: field,
  })),
  education: many(z.strictObject({ institution: field, degree: field, dates: field })),
  projects: many(z.strictObject({ name: field, description: field, technologies: list })),
  certifications: list, githubUrl: field, linkedinUrl: field,
  totalProfessionalExperience: field,
})

const { $schema, ...schema } = z.toJSONSchema(profileSchema, { io: 'input' })
export const responseJsonSchema = schema

function validLink(value, domain) {
  if (!value) return true
  const url = URL.parse(/^https?:\/\//i.test(value) ? value : 'https://' + value)
  return url && !url.username && !url.password &&
    (url.hostname === domain || url.hostname.endsWith('.' + domain))
}

const comparable = text => text.normalize('NFC').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()

// Gemini sometimes adds a period between PDF bullets. Recover the source span
// only if every other character matches, keeping numbers and names intact.
export function sourceDescription(description, source) {
  const target = comparable(description)
  const lines = source.split('\n').map(comparable).filter(Boolean).join('\n')
  const prefix = target.split(/[.\s]/, 1)[0]
  if (!prefix) return description
  for (let start = lines.indexOf(prefix); start !== -1; start = lines.indexOf(prefix, start + 1)) {
    let i = start
    let j = 0
    while (j < target.length && i < lines.length) {
      if (lines[i] === '\n' && target.startsWith('. ', j) && lines[i - 1] !== '.') j++
      if (target[j] !== (lines[i] === '\n' ? ' ' : lines[i])) break
      i++
      j++
    }
    if (j === target.length) return lines.slice(start, i).replaceAll('\n', ' ')
  }
  return description
}

function unsupportedFields(value, source, path, issues) {
  if (value === null) return 0
  if (typeof value === 'string') {
    if (!source.includes(comparable(value))) issues.push({ path, code: 'not_in_resume' })
    return 1
  }
  let count = 0
  for (const [key, item] of Object.entries(value)) {
    count += unsupportedFields(item, source, path + '.' + key, issues)
  }
  return count
}

export function parseProfile(response, source) {
  const finish = response.candidates?.[0]?.finishReason
  if (finish && finish !== 'STOP') return { issues: [{ code: 'incomplete_response' }] }
  let data
  try {
    data = JSON.parse(response.text)
  } catch {
    return { issues: [{ code: 'invalid_json' }] }
  }

  const result = profileSchema.safeParse(data)
  if (!result.success) {
    // Zod messages and unknown keys may contain candidate data.
    const issues = result.error.issues.map(({ path, code, expected, minimum, keys }) => {
      const value = path.reduce((item, key) => item?.[key], data)
      const received = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value
      return { path: path.join('.') || '$', code, expected, received, minimum, unknownKeyCount: keys?.length }
    })
    return { issues }
  }
  const profile = result.data
  const issues = []
  const normalized = comparable(source)
  for (const entry of [...profile.projects, ...profile.workExperience]) {
    if (entry.description && !normalized.includes(comparable(entry.description))) {
      entry.description = sourceDescription(entry.description, source)
    }
  }
  if (!unsupportedFields(profile, normalized, '$', issues)) issues.push({ code: 'empty_profile' })
  if (profile.email && !z.email().safeParse(profile.email).success) issues.push({ path: 'email', code: 'invalid_email' })
  if (!validLink(profile.githubUrl, 'github.com')) issues.push({ path: 'githubUrl', code: 'invalid_url' })
  if (!validLink(profile.linkedinUrl, 'linkedin.com')) issues.push({ path: 'linkedinUrl', code: 'invalid_url' })
  return issues.length ? { issues } : { profile }
}
