# HirePilot live research audit

The Chrome run used Frontend Developer, India, Entry level, Remote and Any employment type. It used the existing resume and temporary MongoDB. The supplied baseline contains totals only. Search indexes, throttling and page content change between runs. The new database started without prior domain history.

| Metric | Supplied baseline | Live audit |
|---|---:|---:|
| Raw results | 274 | 428 |
| Candidates | 50 | 62 |
| Pages processed | 65 | 69 |
| Blocked | 27 | 17 |
| Extraction failures | 7 | 10 |
| Extracted job records | 18 | 19 |
| Matched | 3 | 1 |
| Needs review | 10 | 8 |
| Published recruitment emails | 0 | 1 |
| Workflow seconds | 53.9 | 90.2 |

The first pass extracted 14 records with one match. The supplemental pass made six search queries and 20 web requests in 20.7 seconds. It added five records and no matches. Eight additional URLs were deferred following repeated refusals. Extraction consumed 56.2 seconds across both passes. Groq reported 2,312 tokens. The full browser check took 99.9 seconds.

The 10 rejections comprised eight experience conflicts, one work mode conflict and one duplicate. No record was classified expired or suspicious. The statuses assess fit and do not establish availability.

## Domain breakdown

Reasons can overlap. The domain for page outcomes is the requested host. Job outcomes use the final source host. The excluded column includes rejections, expired records and risk flags.

| Domain | Pages | Blocked | Failed | Jobs | Matched | Review | Excluded | Diagnostics |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| jobs.lever.co | 9 | 0 | 1 | 6 | 0 | 1 | 5 | api enriched (1), listing page (2), http 404 (1), api no new fields (1), Duplicate vacancy (1), Unknown experience (3), Incompatible experience (3), Employment type unknown (4), Below match threshold (4), Incompatible work mode (1) |
| wellfound.com | 8 | 0 | 1 | 6 | 0 | 5 | 1 | http 410 (1), listing page (1), Unknown work mode (2), Check employment type (1), Unknown experience (4), Incompatible experience (1), Below match threshold (1) |
| www.onlyfrontendjobs.com | 8 | 0 | 4 | 1 | 0 | 0 | 1 | listing page (3), dynamic content (1), insufficient evidence (3), Incompatible experience (1), Required skills absent from resume (1), Check employment type (1), Below match threshold (1) |
| job-boards.greenhouse.io | 6 | 0 | 0 | 4 | 0 | 2 | 2 | listing page (2), api enriched (4), Incompatible experience (2), Employment type unknown (4), Unknown work mode (1), Below match threshold (3), Unknown experience (2), Unknown location (2), Confirm role relevance (AI assessment (1) |
| www.weekday.works | 5 | 0 | 0 | 0 | 0 | 0 | 0 | listing page (5) |
| careersat.tech | 5 | 0 | 0 | 0 | 0 | 0 | 0 | listing page (5) |
| www.naukri.com | 3 | 0 | 3 | 0 | 0 | 0 | 0 | dynamic content (3) |
| www.nextknock.in | 2 | 0 | 0 | 0 | 0 | 0 | 0 | listing page (2) |
| www.simplyhired.co.in | 2 | 2 | 0 | 0 | 0 | 0 | 0 | robots 403 (2) |
| www.linkedin.com | 2 | 2 | 0 | 0 | 0 | 0 | 0 | robots denied (2) |
| internshala.com | 2 | 2 | 0 | 0 | 0 | 0 | 0 | restricted (2) |
| in.indeed.com | 2 | 2 | 0 | 0 | 0 | 0 | 0 | http 403 (2) |
| rezifi.com | 1 | 0 | 0 | 1 | 1 | 0 | 0 |  |
| www.remotefront.com | 1 | 1 | 0 | 0 | 0 | 0 | 0 | rate limit (1) |
| newgrad.in | 1 | 0 | 0 | 1 | 0 | 0 | 1 | Incompatible experience (1), Skill coverage unknown (1), Below match threshold (1) |
| hirenews.in | 1 | 0 | 0 | 0 | 0 | 0 | 0 | listing page (1) |
| remotefirstjobs.com | 1 | 1 | 0 | 0 | 0 | 0 | 0 | robots 403 (1) |
| www.shecodes.io | 1 | 1 | 0 | 0 | 0 | 0 | 0 | http 403 (1) |
| www.bayt.com | 1 | 1 | 0 | 0 | 0 | 0 | 0 | http 403 (1) |
| weworkremotely.com | 1 | 0 | 0 | 0 | 0 | 0 | 0 | listing page (1) |
| in.linkedin.com | 1 | 1 | 0 | 0 | 0 | 0 | 0 | robots denied (1) |
| remote.co | 1 | 0 | 1 | 0 | 0 | 0 | 0 | timeout (1) |
| www.upwork.com | 1 | 1 | 0 | 0 | 0 | 0 | 0 | http 403 (1) |
| www.glassdoor.co.in | 1 | 1 | 0 | 0 | 0 | 0 | 0 | http 403 (1) |
| www.remoterocketship.com | 1 | 1 | 0 | 0 | 0 | 0 | 0 | http 403 (1) |
| cutshort.io | 1 | 0 | 0 | 0 | 0 | 0 | 0 | listing page (1) |
| himalayas.app | 1 | 1 | 0 | 0 | 0 | 0 | 0 | http 403 (1) |

## Review queue

The original ten review records were unavailable. These are the eight records in the new run.

1. wellfound.com — Unknown work mode, Check employment type: Internship
2. wellfound.com — Unknown experience
3. wellfound.com — Unknown experience
4. jobs.lever.co — Unknown experience
5. wellfound.com — Unknown experience
6. wellfound.com — Unknown experience
7. job-boards.greenhouse.io — Unknown experience, Unknown location, Employment type unknown, Below match threshold
8. job-boards.greenhouse.io — Unknown experience, Unknown location, Confirm role relevance (AI assessment: equivalent), Employment type unknown, Below match threshold

## Official field recovery

The following fields came from permitted job board APIs across the full run. These are not necessarily review cases.

1. title, description, applicationUrl
2. company, location, description, postedDate
3. company, location, description, postedDate
4. title, company, description, postedDate
5. company, location, description, postedDate

Seven review records still lacked experience evidence. Verify experience requirements on the employer posting before counting a match. No employment, location or work-mode requirements were removed to raise the totals.
