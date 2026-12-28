export function employment(job) {
  const text = [job.title, job.employmentType, job.description?.match(/\b(?:employment type|job type|position type)\s*:\s*([^\n.]{1,40})/i)?.[1]]
    .filter(Boolean).join(' ').replaceAll('_',' ')
  if (/\bintern(?:ship|ships|s)?\b/i.test(text)) return 'Internship'
  if (/\bcontract(?:or)?\b|fixed[- ]term|freelance/i.test(text)) return 'Contract'
  if (/\bpart[- ]?time\b/i.test(text)) return 'Part-time'
  if (/\bfull[- ]?time\b/i.test(text)) return 'Full-time'
  return null
}
