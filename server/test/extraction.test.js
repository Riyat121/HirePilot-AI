import { test } from 'node:test'
import assert from 'node:assert/strict'
import { webUrl, publicAddress } from '../src/services/extraction/access.js'
import { parsePage } from '../src/services/extraction/parse.js'
import { extractWebsites } from '../src/services/extraction/index.js'
import { verifyJobs } from '../src/agents/jobVerification.js'

// Isolated parser and scoring cases. Never sent to a provider.
const source = 'https://example.org/jobs/12345'
const title = 'Junior React Developer'
const profile = { technicalSkills:['React','JavaScript'], projects:[], totalProfessionalExperience:null }
const preferences = { roles:['Frontend Developer'], locations:['India'], workModes:['Remote'], experience:'Entry level' }
const evaluate = jobs => verifyJobs({ extractedJobs:jobs, resumeAnalysis:profile, jobPreferences:preferences })
const posting = { '@type':'JobPosting', title, hiringOrganization:{name:'Example'}, skills:'React',
  jobLocationType:'TELECOMMUTE', jobLocation:{address:{addressCountry:'India'}}, employmentType:'FULL_TIME' }
function parse(data) {
  return parsePage('<script type="application/ld+json">'+JSON.stringify({'@graph':[data]})+'</script>',source).jobs[0]
}

test('rejects local, reserved, credentialed, non-web and nonstandard destinations', async () => {
  for (const value of ['http://127.1','https://[::1]','file:///x','https://localhost','https://a@host.org','http://host.org:8000']) assert.equal(webUrl(value),null)
  for (const ip of ['127.0.0.1','169.254.169.254','10.0.0.1','192.168.1.2','100.64.0.1','::1','0.0.0.0','168.63.129.16']) assert.equal(publicAddress(ip),false)
  const input = [{url:'http://127.0.0.1',jobRole:title}]
  const result = await extractWebsites(input)
  assert.equal(result.extractionStats.pagesBlocked,1)
  assert.deepEqual(result.extractedJobs,[])
  await assert.rejects(extractWebsites(input,{signal:AbortSignal.abort()}))
})

test('keeps evidence and nulls, skips login pages and ignores unrelated email', () => {
  const job = parse(posting)
  assert.equal(job.title,title)
  assert.equal(job.evidence.company.method,'json-ld')
  assert.equal(job.salary,null)
  assert.throws(()=>parsePage('<input type=password>',source),/restricted/)
  const plain = parsePage('<h1>'+title+'</h1><p>Company: Example</p><p>Support: help@example.org</p>',source).jobs[0]
  assert.equal(plain.recruitmentEmail,null)
  assert.equal(plain.company,'Example')
  assert.equal(parsePage('<p>Send your CV to jobs@example.org</p>',source).jobs[0].recruitmentEmail,'jobs@example.org')
})

test('availability and eligibility are separate, hard constraints override high scores', async () => {
  const job = parse(posting)
  const result = await evaluate([job,{...job,sourceUrl:'https://example.com/jobs/12345'}])
  const [first,second] = result.verifiedJobs
  assert.equal(first.verificationStatus,'matched')
  assert.equal(first.availability,'unknown')
  assert.equal(first.matchScore,100)
  assert.equal(second.verificationStatus,'rejected')
  assert.equal(result.verificationStats.duplicates,1)
  for (const [change,status] of [
    [{title:'Backend Developer'},'rejected'], [{workMode:'Hybrid'},'rejected'], [{experience:'6 years'},'rejected'],
    [{location:'US only'},'rejected'], [{deadline:'2000-01-01'},'expired'],
    [{description:'No longer accepting applications'},'expired'],
    [{description:'Pay a registration fee'},'suspicious'],
    [{applicationUrl:'https://bit.ly/example'},'suspicious'],
    [{location:null},'needs_review'], [{requiredSkills:'React, Angular'},'needs_review'],
  ]) {
    const {verifiedJobs:[checked]} = await evaluate([{...job,...change}])
    assert.equal(checked.verificationStatus,status,JSON.stringify(change))
  }
})

test('employment preference keeps internships distinct even if marked full time', async () => {
  const job = parse({...posting,title:'Frontend Developer Intern'})
  const check = async (j,employmentType) => (await verifyJobs({
    extractedJobs:[j], resumeAnalysis:profile, jobPreferences:{...preferences,employmentType},
  })).verifiedJobs[0]
  assert.equal((await check(job,'Any')).verificationStatus,'needs_review')
  assert.equal((await check(job,'Full-time')).verificationStatus,'rejected')
  assert.equal((await check(job,'Internship')).verificationStatus,'matched')
  assert.equal((await check({...job,title,employmentType:null},'Full-time')).verificationStatus,'needs_review')
})

test('published domain and mailto evidence exclude social links and unrelated mailboxes', () => {
  const page = parsePage('<h1>'+title+'</h1><p>Apply via <a href="mailto:jobs@example.org">email</a></p><a href="https://example.org/">Company website</a>',source)
  assert.equal(page.jobs[0].companyDomain,'example.org')
  assert.equal(page.jobs[0].evidence.recruitmentEmail.method,'mailto')
  assert.equal(parse({...posting,hiringOrganization:{name:'Example',sameAs:'https://linkedin.com/company/example'}}).companyWebsite,null)
})

test('domain reliability changes ranking and direct openings outrank generic boards', async () => {
  const {rankValue} = await import('../src/services/sourcePerformance.js')
  const item = {url:source,sourceDomain:'example.org',title,jobRole:title}
  const history = {attempts:10,successes:0,blocked:10,failures:0}
  assert.ok(rankValue(item)>rankValue(item,history))
  assert.ok(rankValue(item)>rankValue({...item,url:'https://indeed.com/jobs',sourceDomain:'indeed.com'}))
})

test('low match count triggers targeted follow-ups without dropping constraints', async () => {
  const {followupQueries,needsResearch} = await import('../src/agents/adaptiveResearch.js')
  const {env} = await import('../src/config/env.js')
  const state = {
    verificationStats:{counts:{matched:0,needs_review:10}}, searchResults:[{url:source}],
    jobPreferences:{...preferences,employmentType:'Full-time'}, searchQueries:[],
  }
  assert.equal(needsResearch(state),env.adaptive.queries>0 && (env.adaptive.minMatches>0 || env.adaptive.minRelevant>10))
  const queries = followupQueries(state)
  assert.ok(queries.length<=env.adaptive.queries)
  for (const entry of queries) assert.match(entry.query,/Entry level India Remote Full-time/)
  assert.equal(followupQueries({...state,searchQueries:queries}).length,0)
})

test('entry signals, explicit conflicts, flexible mode and uncertain availability remain independent',async()=>{
  const {level}=await import('../src/services/jobs/matching.js')
  for (const title of ['Trainee','Associate Software Engineer','Graduate Engineer','SDE-1','Junior Developer','Software Engineer I']) {
    assert.equal(level(title,null),'Entry level')
  }
  const check=async change=>(await verifyJobs({
    extractedJobs:[{...parse(posting),title:'Associate Software Engineer',...change}],
    resumeAnalysis:profile,jobPreferences:{...preferences,roles:['Software Engineer'],workModes:['Flexible']},
  })).verifiedJobs[0]
  for (const workMode of ['Remote','Hybrid','On-site']) {
    const job=await check({workMode})
    assert.equal(job.availability,'unknown')
    assert.equal(job.suitabilityStatus,'matched')
  }
  assert.equal((await check({experience:'6 years'})).verificationStatus,'rejected')
  const expired=await check({deadline:'2000-01-01'})
  assert.equal(expired.suitabilityStatus,'matched')
  assert.equal(expired.verificationStatus,'expired')
})
