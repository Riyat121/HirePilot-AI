import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { parsePage } from '../src/services/extraction/parse.js'
import { extractedJob } from '../src/state/verification.js'
import { verifyJobs } from '../src/agents/jobVerification.js'
import { inspectJob } from '../src/services/recruiterEligibility.js'
import { resolveJob } from '../src/agents/recruiterResearch.js'
import { recipient } from '../src/agents/emailWriting.js'
import { rememberJobs } from '../src/services/recruiterReplay.js'
import { processDraft } from '../src/controllers/draftController.js'
import Draft from '../src/models/EmailDraft.js'

const url='https://reemoat.com/careers/software-engineer-intern/'
const email='jobs@reemoat.com'
const title='Software Engineer Intern'
function posting(content,metadata={}) {
  const ld={'@type':'JobPosting',title,hiringOrganization:{name:'Reemoat'},jobLocationType:'TELECOMMUTE',...metadata}
  const {jobs}=parsePage('<script type="application/ld+json">'+JSON.stringify(ld)+'</script><main><h1>'+title+
    '</h1><h2>How to apply</h2>'+content+'</main><footer>info@reemoat.com</footer>',url)
  return extractedJob.parse({...jobs[0],jobRole:title,candidateUrl:url})
}
async function verify(job,locations) {
  const {verifiedJobs}=await verifyJobs({extractedJobs:[job],jobPreferences:{locations,roles:[title],experience:'Entry level',workModes:['Flexible']},
    resumeAnalysis:{technicalSkills:[],projects:[]}})
  return inspectJob(verifiedJobs[0])
}
const page=posting('<p>Send your CV to<br>'+email+'</p><h3>Countries you can work from</h3><p>You can work from any of these 4 countries: Austria, United Kingdom, Bosnia and Herzegovina and Uruguay.</p>')
test('country list survives extraction and overrides remote eligibility',async()=>{
  assert.equal(page.recruitmentEmail,email)
  assert.deepEqual(page.allowedCountries,['AT','GB','BA','UY'])
  const india=await verify(page,['India'])
  assert.equal(india.verificationStatus,'rejected')
  assert.equal(india.recruiterDecision.eligible,false)
  assert.ok(india.verificationReasons.some(reason=>reason.includes('exclude India')))
  assert.equal((await verify(page,['London, UK'])).verificationStatus,'needs_review')
  assert.equal((await verify(page,['India','London, UK'])).recruiterDecision.eligible,true)
  assert.equal((await verify(page,['Remote'])).scoreBreakdown.location,null)
})

test('structured country lists and mailto-only application instructions reach a review draft',async()=>{
  const job=posting('<a href="mailto:jobs%40reemoat.com?subject=Application">Apply for this internship</a>',{
    applicantLocationRequirements:[{'@type':'Country',name:'United Kingdom'},{'@type':'Country',name:'United States'}],
  })
  assert.equal(job.evidence.recruitmentEmail.method,'mailto')
  const uk=await verify(job,['London, UK'])
  const contact=await resolveJob(uk,{domain:'reemoat.com',pages:[]},{signal:new AbortController().signal,dns:new Map([['reemoat.com','mx_present']])})
  assert.equal(contact.status,'published_for_role')
  assert.equal(recipient(uk,contact),email)
  assert.equal(recipient(uk,{...contact,status:'needs_review'}),'')
  assert.equal(recipient(await verify(job,['India']),contact),'')
})

test('manual recipient is validated, survives reopening and invalidates prior approval',async t=>{
  const db=await MongoMemoryServer.create()
  t.after(async()=>{await mongoose.disconnect();await db.stop()})
  await mongoose.connect(db.getUri())
  const job=await verify(page,['London, UK'])
  const resumeId=String(new mongoose.Types.ObjectId())
  const executionId=randomUUID()
  rememberJobs(executionId,[job],[],resumeId)
  const key={executionId,jobId:job.jobId}
  await Draft.create({resumeId,jobId:job.jobId,revision:1,recipientEmail:'',approvalStatus:'approved',subject:title,body:title})
  const save={...key,action:'save',revision:1,subject:title,body:title}
  assert.equal((await processDraft({...save,recipientEmail:email+'\nBcc: '+email},{})).statusCode,400)
  const result=await processDraft({...save,recipientEmail:email},{})
  assert.equal(result.body.draft.approvalStatus,'pending')
  assert.equal(result.body.draft.recipientSource,'manual')
  assert.equal((await processDraft({...key,action:'approve',revision:1},{})).statusCode,409)
  assert.equal((await processDraft({...key,action:'approve',revision:2},{})).body.draft.approvalStatus,'approved')
  const reopened=await processDraft({...key,action:'generate'},{})
  assert.equal(reopened.body.draft.recipientEmail,email)
  assert.equal(reopened.body.draftStats.groqTokens,0)
})

test('explicit country-only and exclusion rules take precedence over remote',async()=>{
  const open=posting('Remote')
  for (const description of ['Remote: US only','Remote worldwide except India.','We cannot hire in India.']) {
    assert.equal((await verify({...open,description},['India'])).verificationStatus,'rejected')
  }
})
