import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyEmail, emailEvidence, employerDomain, inspectContactPage, portalInstruction } from '../src/services/contactEvidence.js'
import { researchRecruiters } from '../src/agents/recruiterResearch.js'
import { contact } from '../src/state/recruiter.js'

// Isolated parser and routing checks. No live company or mailbox is contacted.
const sourceUrl = 'https://example.org/careers'

test('only visible instructions and real mailto attributes supply evidence',()=>{
  const page = inspectContactPage('<main><p hidden>careers@example.org</p><p>Send your resume to <a href="mailto:apply@example.org?subject=CV">our team</a></p><p>privacy@example.org</p></main>',sourceUrl)
  assert.equal(page.contacts.length,1)
  assert.equal(page.contacts[0].email,'apply@example.org')
  assert.equal(page.contacts[0].contactType,'direct_application')
  assert.match(page.contacts[0].evidence,/apply@example.org/)
  assert.equal(emailEvidence('jobs [at] example.org',sourceUrl).length,0)
  assert.equal(contact.safeParse({...page.contacts[0], evidence:null}).success,false)
})

test('distinguishes teams, HR and unrelated addresses without inventing a domain',()=>{
  assert.equal(employerDomain('Example Ltd',sourceUrl),'example.org')
  assert.equal(employerDomain('Swift','https://goswift.in/',true),'goswift.in')
  assert.equal(employerDomain('Swift','https://goswift.in/'),null)
  assert.equal(employerDomain('Lever','https://jobs.lever.co/example'),null)
  assert.equal(employerDomain('Example','https://examplejobs.com/'),null)
  assert.equal(classifyEmail('careers@example.org',''),'recruitment_team')
  assert.equal(classifyEmail('hr@example.org',''),'hr_department')
  assert.equal(classifyEmail('info@example.org',''),'general_contact')
  for (const local of ['support','sales','legal','no-reply','privacy']) {
    assert.equal(classifyEmail(local+'@example.org','Send your CV to'),'irrelevant')
  }
})

test('portal rules take priority, skip nonmatches and group roles without sharing instructions',async()=>{
  assert.equal(portalInstruction('Apply via the portal or send your CV by email.'),null)
  const job = {company:'Example',title:'Designer',sourceUrl,verificationStatus:'matched',
    description:'Please apply only through the portal. Email jobs@example.org for inquiries.'}
  const events = []
  const {recruiterStats:stats,recruiterContacts:rows} = await researchRecruiters({verifiedJobs:[
    job,{...job,title:'Analyst',description:'We do not accept email applications.'},
    ...['expired','rejected','suspicious','needs_review'].map(verificationStatus=>({...job,verificationStatus})),
  ]},{progress:(_,event)=>events.push(event.recruiter)})
  assert.equal(stats.companies,1)
  assert.equal(stats.portalOnly,2)
  assert.equal(stats.searches,0)
  assert.ok(rows.every(r=>!r.email && r.status==='portal_only'))
  assert.notEqual(rows[0].jobId,rows[1].jobId)
  assert.notEqual(rows[0].evidence,rows[1].evidence)
  assert.equal(events.at(-1).processed,1)
  await assert.rejects(researchRecruiters({verifiedJobs:[job]},{signal:AbortSignal.abort()}))
})

test('a mailto link cannot override a restricted-purpose address',()=>{
  const page = inspectContactPage('<main><p>For reasonable accommodation during hiring contact <a href="mailto:hr@example.org">hr@example.org</a></p></main>',sourceUrl)
  assert.equal(page.contacts.length,0)
})

test('review routing preserves state and only permits a relevant identifiable employer',async()=>{
  const {rememberJobs,manualResearch}=await import('../src/services/recruiterReplay.js')
  const {randomUUID}=await import('node:crypto')
  const review = {company:'Example',title:'Software Engineer I',sourceUrl,roleRelevance:1,
    verificationStatus:'needs_review',availability:'unknown',description:'Apply only via the portal.'}
  const progress=[]
  const result=await researchRecruiters({verifiedJobs:[review,{...review,company:'Unknown'},
    {...review,company:'Elsewhere',roleRelevance:0},{...review,availability:'expired',title:'Other'}]},
    {progress:(_,event)=>progress.push(event.recruiter)})
  const {verifiedJobs,recruiterStats:stats}=result
  assert.equal(stats.matchedJobs,0)
  assert.equal(stats.reviewJobs,4)
  assert.equal(stats.eligibleJobs,1)
  assert.equal(stats.processed,1)
  assert.deepEqual(stats,progress.at(-1))
  assert.equal(verifiedJobs[0].verificationStatus,'needs_review')
  assert.ok(verifiedJobs.every(job=>job.automaticSendingEligible===false))
  const executionId=randomUUID()
  rememberJobs(executionId,verifiedJobs)
  const request={executionId,jobId:verifiedJobs[0].jobId}
  assert.equal((await manualResearch({...request,url:sourceUrl})).statusCode,400)
  assert.equal((await manualResearch({...request,jobId:verifiedJobs[1].jobId})).statusCode,404)
  const {body}=await manualResearch(request)
  assert.equal(body.contact.status,'portal_only')
  assert.equal(body.contact.automaticSendingEligible,false)
  assert.equal(body.recruiterStats.searches,0)
})
