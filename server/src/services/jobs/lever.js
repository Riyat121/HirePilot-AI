import { paginatedJobs, plain } from './feed.js'

export async function lever(slug, company) {
  const { jobs, partialError } = await paginatedJobs(page =>
    'https://api.lever.co/v0/postings/' + slug + '?mode=json&limit=50&skip=' + (page - 1) * 50)
  const listings = jobs.map(job => {
    const range = job.salaryRange
    const lists = (job.lists || []).map(item => item.text + ': ' + plain(item.content))
    return {
      employmentType: job.categories?.commitment, title: job.text, company, location: job.categories?.allLocations?.join(' / ') || job.categories?.location, country: job.country,
      description: [job.descriptionPlain, ...lists, job.additionalPlain].filter(Boolean).join('\n'),
      url: job.applyUrl || job.hostedUrl, postedAt: job.createdAt, workMode: job.workplaceType,
      salary: range ? [range.currency, [range.min, range.max].filter(v => v != null).join(' - '), range.interval].join(' ') : job.salaryDescriptionPlain,
    }
  })
  return { listings, partialError }
}
