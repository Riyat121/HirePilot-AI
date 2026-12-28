import * as he from 'he'

export function plain(html = '') {
  return he.decode(he.decode(html || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim()
}

export async function fetchJobs(url, field, signal = AbortSignal.timeout(12000)) {
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } })
  if (!response.ok) throw Object.assign(new Error('Provider HTTP error'), { status: response.status })
  const data = await response.json()
  const jobs = field ? data[field] : data
  if (!Array.isArray(jobs)) throw new Error('Invalid feed')
  return jobs
}

// Each board is an independent task, including boards on the same platform.
export function boards(source, config, fetchBoard) {
  return config.split(',').map(s => s.trim()).filter(Boolean).map(entry => {
    const [slug, company = slug] = entry.split(':')
    return { source, board: slug, run: () => fetchBoard(encodeURIComponent(slug), company) }
  })
}

export async function paginatedJobs(pageUrl, field, maxPages = 100) {
  const jobs = []
  const signal = AbortSignal.timeout(18000)
  for (let page = 1; page <= maxPages; page++) {
    try {
      const batch = await fetchJobs(pageUrl(page), field, signal)
      if (batch.length && jobs.length && batch[0].id === jobs[0].id) throw new Error('Repeated page')
      jobs.push(...batch)
      if (batch.length < 50) return { jobs }
    } catch (error) {
      if (!jobs.length) throw error
      return { jobs, partialError: error }
    }
  }
  return { jobs, partialError: new Error('Page limit reached') }
}
