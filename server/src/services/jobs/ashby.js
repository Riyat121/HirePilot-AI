import { fetchJobs } from './feed.js'

export async function ashby(slug, company) {
  const jobs = await fetchJobs('https://api.ashbyhq.com/posting-api/job-board/' + slug + '?includeCompensation=true', 'jobs')
  return jobs.map(job => ({
    listed: job.isListed, country: job.address?.postalAddress?.addressCountry, employmentType: job.employmentType, title: job.title, company, location: [job.location, ...(job.secondaryLocations || []).map(item => item.location)].filter(Boolean).join(' / '),
    description: job.descriptionPlain, url: job.applyUrl || job.jobUrl,
    postedAt: job.publishedAt, workMode: job.workplaceType || (job.isRemote ? 'Remote' : null),
    salary: job.compensation?.compensationTierSummary || job.compensation?.scrapeableCompensationSalarySummary,
  }))
}
