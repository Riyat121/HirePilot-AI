import { fetchJobs, plain } from './feed.js'

export async function greenhouse(slug, company) {
  const jobs = await fetchJobs('https://boards-api.greenhouse.io/v1/boards/' + slug + '/jobs?content=true', 'jobs')
  return jobs.map(job => ({
    title: job.title, company: job.company_name || company, location: job.location?.name,
    get description() { return plain(job.content) },
    url: job.absolute_url, postedAt: job.first_published,
    expiresAt: job.application_deadline,
  }))
}
