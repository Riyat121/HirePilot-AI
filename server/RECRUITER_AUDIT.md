# Recruiter research audit

## Reported 27-job run

Verification produced 0 matches, 14 review jobs, 12 rejections and 1 expired job. Both workflow paths call recruiterResearch. The earlier queue filter admitted only matches. This accounts for zero eligible jobs, zero companies, and no email searches. The existing recruiter timeout starts inside the agent. A 103.3-second overall duration does not establish that it expired.

The old response was transient. The database had no saved workflow verification rows. The original 14 individual reasons and employer names cannot be derived from the totals. The run below uses a different sample.

## Independent replay

The workspace held 19 older search candidates. One permitted extraction pass produced 20 job records including linked postings. The same records and stored profile were evaluated twice with Groq disabled. Preferences were Software engineer, India, Entry level, Flexible and Full-time. No new discovery queries or model calls were made. The 26 searches below were employer research only.

| Metric | Before | After |
|---|---:|---:|
| Matched | 0 | 0 |
| Needs review | 8 | 5 |
| Rejected | 12 | 15 |
| Eligible for recruiter research | 0 | 5 |
| Companies researched | 0 | 5 |

All 20 records had company names. None had an identifiable official domain at intake. Three ION jobs had explicit locations outside India that the previous rules failed to recognize. No match threshold changed. Five employers completed in 48.906 seconds, leaving 31.094 seconds of the 80-second budget. Final progress counters matched the agent result. Three restricted pages were skipped. DuckDuckGo was blocked and Google CSE was rate limited on searches with results from other engines.

Drivetrain's [posting](https://jobs.lever.co/drivetrain/c677fe8d-8f9d-483e-b523-62c77e1a0fb7) gave explicit application instructions for careers@drivetrain.ai. MX was present. The company domain was not independently corroborated, so the contact requires review. Zimperium's HR address was for accommodation requests and was excluded. No send action exists.

## Every verification decision in the replay

| Company | Job | Before | Before reasons | After | After reasons | Research |
|---|---|---|---|---|---|---|
| Weekday | Software Engineer Intern | rejected | Incompatible employment type | rejected | Incompatible employment type | rejected, mandatory conflict |
| Photon | Frontend Developer (Vue.js) | needs_review | Unknown experience | needs_review | Unknown experience | eligible |
| Drivetrain | Software Engineer (Data Engineering) | needs_review | Unknown experience | needs_review | Unknown experience | eligible |
| ION Group | Software Developer/Engineer - Graduate Development Program | needs_review | Unknown location | rejected | Incompatible location | rejected, mandatory conflict |
| Nightfall AI | Senior Frontend Engineer | rejected | Incompatible experience | rejected | Incompatible experience | rejected, mandatory conflict |
| SonicWall | Principal Frontend Engineer - React and TypeScript experience is required | rejected | Incompatible experience, Employment type unknown, Below match threshold | rejected | Incompatible experience, Employment type unknown, Below match threshold (68 of 70 required) | rejected, mandatory conflict |
| HighLevel | Software Development Engineer II (Fullstack) - Contacts | rejected | Incompatible experience, Employment type unknown, Below match threshold | rejected | Incompatible experience, Employment type unknown, Below match threshold (68 of 70 required) | rejected, mandatory conflict |
| PayPay India | 09.Frontend Engineer | rejected | Incompatible experience, Employment type unknown, Below match threshold | rejected | Incompatible experience, Employment type unknown, Below match threshold (68 of 70 required) | rejected, mandatory conflict |
| HighLevel | Software Development Engineer II - CRM | rejected | Incompatible experience, Employment type unknown, Below match threshold | rejected | Incompatible experience, Employment type unknown, Below match threshold (66 of 70 required) | rejected, mandatory conflict |
| HighLevel | Software Development Engineer III (Backend) - Contacts | rejected | Incompatible experience, Employment type unknown, Below match threshold | rejected | Incompatible experience, Employment type unknown, Below match threshold (64 of 70 required) | rejected, mandatory conflict |
| HighLevel | Software Development Engineer II (Frontend) - Opportunities | rejected | Incompatible experience, Employment type unknown, Below match threshold | rejected | Incompatible experience, Employment type unknown, Below match threshold (63 of 70 required) | rejected, mandatory conflict |
| Zimperium | AI Software Engineer (DevOps) - Bangalore, India | needs_review | Unknown experience, Below match threshold | needs_review | Unknown experience, Below match threshold (63 of 70 required) | eligible |
| Ritual | Frontend Engineer | needs_review | Unknown experience, Unknown location, Employment type unknown, Below match threshold | needs_review | Unknown experience, Unknown location, Employment type unknown, Below match threshold (58 of 70 required) | eligible |
| PradeepIT Consulting Services Pvt Ltd | Frontend Developer \| Vue.Js or Next Js | rejected | Incompatible experience, Skill coverage unknown, Below match threshold | rejected | Incompatible experience, Skill coverage unknown, Below match threshold (55 of 70 required) | rejected, mandatory conflict |
| ION Group | Software Developer, 2027 Leadership Development Program, ION Group, India | needs_review | Unknown experience, Skill coverage unknown, Below match threshold | needs_review | Unknown experience, Skill coverage unknown, Below match threshold (55 of 70 required) | eligible |
| ION Group | Software Developer, 2027 Leadership Development Program, Uniondale | rejected | Incompatible location, Unknown experience, Skill coverage unknown, Below match threshold | rejected | Incompatible location, Unknown experience, Skill coverage unknown, Below match threshold (45 of 70 required) | rejected, mandatory conflict |
| ION Group | Software Developer, 2027 Leadership Development Program, Houston | needs_review | Unknown experience, Unknown location, Skill coverage unknown, Below match threshold | rejected | Incompatible location, Unknown experience, Skill coverage unknown, Below match threshold (45 of 70 required) | rejected, mandatory conflict |
| ION Group | Software/Artificial Intelligence Engineer - Graduate Development Program | needs_review | Unknown location, Confirm role relevance, Below match threshold | rejected | Incompatible location, Below match threshold (45 of 70 required) | rejected, mandatory conflict |
| Drivetrain | Software Development Engineer in Test (SDET) / Senior SDET | rejected | Incompatible experience, Below match threshold | rejected | Incompatible experience, Below match threshold (45 of 70 required) | rejected, mandatory conflict |
| Emergent Labs | Staff Engineer - Frontend | rejected | Incompatible experience, Employment type unknown, Below match threshold | rejected | Incompatible experience, Employment type unknown, Below match threshold (33 of 70 required) | rejected, mandatory conflict |

## Public company searches and inspected pages

Links are logged without URL parameters. Restricted requests are listed separately by outcome.

### Photon (not_found)

- `"Photon" careers email`
- `"Photon" recruitment contact`
- `"Photon" hiring send resume`
- `"Photon" "Frontend Developer (Vue.js)" apply email`
- `"Photon" human resources contact`

- [https://www.photon.com/careers](https://www.photon.com/careers) — inspected
- [https://www.frontendengineers.com/jobs/frontend-developer-vuejs-offshore-at-photon-c89a080f](https://www.frontendengineers.com/jobs/frontend-developer-vuejs-offshore-at-photon-c89a080f) — inspected
- [https://himalayas.app/companies/photon/jobs/frontend-developer-vue-js-offshore](https://himalayas.app/companies/photon/jobs/frontend-developer-vue-js-offshore) — restricted
- [https://www.photon.com/](https://www.photon.com/) — inspected
- [https://www.photon.com/contact](https://www.photon.com/contact) — inspected

### Drivetrain (needs_review)

- `"Drivetrain" careers email`
- `"Drivetrain" recruitment contact`
- `site:drivetrain.ai careers email`
- `"Drivetrain" hiring send resume`
- `"Drivetrain" "Software Engineer (Data Engineering)" apply email`
- `"Drivetrain" human resources contact`

- [https://jobs.lever.co/drivetrain/c677fe8d-8f9d-483e-b523-62c77e1a0fb7](https://jobs.lever.co/drivetrain/c677fe8d-8f9d-483e-b523-62c77e1a0fb7) — inspected
- [https://www.rgjobs.in/job/2109/drivetrain](https://www.rgjobs.in/job/2109/drivetrain) — inspected
- [https://www.remotesource.com/jobs/rmpuPw1_xObbXvJ7YpBtY-software-engineer-data-engineering-at-drivetrain](https://www.remotesource.com/jobs/rmpuPw1_xObbXvJ7YpBtY-software-engineer-data-engineering-at-drivetrain) — inspected
- [https://startup.jobs/software-engineer-data-engineering-drivetrain-6368638](https://startup.jobs/software-engineer-data-engineering-drivetrain-6368638) — restricted
- [https://remotavia.com/jobs/software-engineer-data-engineering-drivetrain-e5a7d](https://remotavia.com/jobs/software-engineer-data-engineering-drivetrain-e5a7d) — inspected

### Zimperium (not_found)

- `"Zimperium" careers email`
- `"Zimperium" recruitment contact`
- `"Zimperium" hiring send resume`
- `"Zimperium" "AI Software Engineer (DevOps) - Bangalore, India" apply email`
- `"Zimperium" human resources contact`

- [https://zimperium.com/company/careers](https://zimperium.com/company/careers) — inspected
- [https://openroles.in/jobs/zimperium-ai-software-engineer-devops-bangalore-india-6abf98746c4e6372676e15fa](https://openroles.in/jobs/zimperium-ai-software-engineer-devops-bangalore-india-6abf98746c4e6372676e15fa) — inspected
- [https://zimperium.com/contact-us](https://zimperium.com/contact-us) — inspected

### Ritual (not_found)

- `"Ritual" careers email`
- `"Ritual" recruitment contact`
- `"Ritual" hiring send resume`
- `"Ritual" "Frontend Engineer" apply email`
- `"Ritual" human resources contact`

- [https://ritual.com/pages/careers](https://ritual.com/pages/careers) — inspected
- [https://ritual.co/careers](https://ritual.co/careers) — inspected
- [https://corporate.ritual.co/careers](https://corporate.ritual.co/careers) — inspected
- [https://teams.ritual.co/hc/en-us/articles/4485485984659-How-do-I-contact-Ritual](https://teams.ritual.co/hc/en-us/articles/4485485984659-How-do-I-contact-Ritual) — restricted
- [https://ritual.com/](https://ritual.com/) — inspected

### ION Group (not_found)

- `"ION Group" careers email`
- `"ION Group" recruitment contact`
- `"ION Group" hiring send resume`
- `"ION Group" "Software Developer, 2027 Leadership Development Program, ION Group, India" apply email`
- `"ION Group" human resources contact`

- [https://iongroup.com/careers](https://iongroup.com/careers) — inspected
- [https://iongroup.com/](https://iongroup.com/) — inspected
- [https://iongroup.com/corporates/contact-us](https://iongroup.com/corporates/contact-us) — inspected
- [https://iongroup.com/jobs/software-developer-2027-leadership-development-program-ion-group-india-6f66cbb4-c882-4234-b84e-68baea56e1ea](https://iongroup.com/jobs/software-developer-2027-leadership-development-program-ion-group-india-6f66cbb4-c882-4234-b84e-68baea56e1ea) — inspected
- [https://ion-group.com/contacts.html](https://ion-group.com/contacts.html) — inspected

## Separate manual check

Clicking Find Recruitment Email in Chrome on the saved Drivetrain card made one POST to /api/agents/recruiter. There were no upload, discovery or full workflow requests. The manual lookup used 6 employer queries, inspected 4 pages, encountered 1 restriction and returned the review address in 22.451 seconds. The manual check is excluded from the five-company totals.
