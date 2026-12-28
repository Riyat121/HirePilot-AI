import { smokeLogin } from '../testSupport/smokeLogin.js'
const [file, portfolio, role = 'Frontend developer'] = process.argv.slice(2)
if (!file || !portfolio) throw new Error('Provide a PDF path and portfolio URL')
const prefs = ['India','Entry level','Remote']
import { MongoMemoryServer } from 'mongodb-memory-server'
import { chromium } from 'playwright-core'
import { createServer } from '../../client/node_modules/vite/dist/node/index.js'
import { once } from 'node:events'
import { resolve } from 'node:path'
import mongoose from 'mongoose'
import app from '../src/app.js'
import assert from 'node:assert/strict'

const db=await MongoMemoryServer.create()
let browser,api,vite
try{
 await mongoose.connect(db.getUri())
 app.on('error',e=>console.log('app',e.name))
 api=app.listen(0,'127.0.0.1')
 await once(api,'listening')
 const target='http://127.0.0.1:'+api.address().port
 vite=await createServer({root:resolve('../client'),mode:'test',server:{hmr:false,watch:null,host:'127.0.0.1',port:0,proxy:{'/api':target}}})
 await vite.listen()
 browser=await chromium.launch({channel:'chrome'})
 const page=await browser.newPage()
 const overall=performance.now()
 page.on('requestfailed',r=>console.log('requestFailed',r.failure().errorText))
 const origin='http://127.0.0.1:'+vite.httpServer.address().port
 await smokeLogin(page.request,origin)
 await page.goto(origin)
 await page.getByLabel('Remove Product Designer').click()
 const input=page.getByPlaceholder('e.g. Product Designer')
 await input.fill(role)
 await input.press('Enter')
 for(const [i,value] of prefs.entries())await page.locator('select').nth(i).selectOption({label:value})
 await page.locator('input[type=url]').first().fill(portfolio)
 await page.locator('input[type=file]').setInputFiles(file)
 {
 let runs=0,boards=0
 page.on('request',r=>{if(r.url().endsWith('/agents/run'))runs++;if(r.url().endsWith('/jobs/discover'))boards++})
 page.on('pageerror',e=>console.log(e.name))
 // Chrome can discard streamed response bodies before Playwright reads them.
 await page.evaluate(()=>{
   const original=window.fetch
   window.framesRead={}
   window.fetch=async (...args)=>{
     const response=await original(...args)
     if(response.headers.get('content-type')?.includes('event-stream')){
       window.framesRead[new URL(response.url).pathname]=response.clone().text()
     }
     return response
   }
 })
 async function frames(path){
   await page.waitForFunction(key=>!!window.framesRead[key],path,{timeout:45000})
   return page.evaluate(key=>window.framesRead[key],path)
 }
 await page.getByRole('button',{name:'Find Jobs'}).click()
 const u=await frames('/api/resume/upload')
 assert.ok(u.includes('analyzing') && u.includes('event: result'), 'Upload stream failed')
 const data=(await frames('/api/agents/run')).split('\n').filter(l=>l.startsWith('data: ')).map(l=>JSON.parse(l.slice(6)))
 const final=data.pop()
 const jobFirst=final.verifiedJobs.filter(j=>j.strategies.includes('jobFirst'))
 console.log([...new Set(data.map(d=>d.step))],final.agentStatus,final.durationMs,final.researchStats?.resultsFetched,final.searchResults?.length,final.message)
 assert.equal(runs,1);assert.equal(boards,0)
 await page.getByText('Research completed',{exact:true}).first().waitFor({timeout:4000})
 assert.ok(final.recruiterStats)
 assert.equal(final.recruiterStats.matchedJobs,jobFirst.filter(j=>j.verificationStatus==='matched').length)
 assert.equal(final.recruiterStats.eligibleJobs,jobFirst.filter(j=>j.recruiterDecision.eligible).length)
 assert.ok(final.recruiterContacts.every(row=>row.automaticSendingEligible===false))
 assert.equal(data.filter(e=>e.step==='recruiting').at(-1).recruiter.processed + final.recruiterStats.deferredCompanies,final.recruiterStats.companies)
 console.log('CONTACTS',final.recruiterStats)
 console.log('VERIFICATION',final.verificationStats,final.groqTokens,'totalms',final.durationMs)
 console.log('rejections',final.verifiedJobs?.filter(j=>j.verificationStatus==='rejected').map(j=>j.verificationReasons.filter(s=>/Incompatible|Duplicate|Unrelated|Training/.test(s))))
 assert.equal(data.filter(e=>e.step==='verifying').at(-1).verification.processed,jobFirst.length)
 console.log('TOTALS',final.researchStats.resultsFetched,final.searchResults.length,final.groqTokens,final.durationMs)
 const {pages,...summary}=final.extractionStats
 console.log('extraction',summary,'children',pages.filter(p=>p.depth>0).length)
 assert.equal(data.filter(e=>e.step==='extracting').at(-1).extraction.pagesProcessed,summary.pagesProcessed)
 if(final.extractedJobs.length){
 await page.getByText(/Match score/).first().click()
 assert.ok(await page.locator('article').count()>0)
 for (const [key,name] of Object.entries({matched:'Matched Jobs',needs_review:'Needs Review',rejected:'Rejected',expired:'Expired',suspicious:'Suspicious'})){
 await page.getByRole('button',{name:new RegExp(name)}).click()
 assert.equal(await page.locator('article').count(),final.verificationStats.counts[key])
 assert.equal(await page.getByText('Find Recruitment Email',{exact:true}).count(),final.verifiedJobs.filter(j=>j.verificationStatus===key && j.recruiterDecision.eligible).length)
 }
 await page.getByRole('button',{name:new RegExp(['Matched Jobs','Needs Review','Rejected','Expired','Suspicious'][Object.values(final.verificationStats.counts).findIndex(n=>n)])}).click()
 await page.locator('summary').filter({hasText:'Source evidence'}).first().click()
 await page.getByRole('button',{name:/Original candidates/}).click()
 }
 await page.locator('summary').filter({hasText:'Agent Activity'}).click()
 assert.equal(await page.locator('ol li').count(),final.searchQueries.length)
 const cards=page.locator('article')
 assert.equal(await cards.count(),final.searchResults.length)
 if (!final.searchResults.length) throw new Error("Live search produced no results")
 const first=final.searchResults[0]
 assert.equal(await cards.first().locator('a').getAttribute('href'),first.url)
 await page.getByLabel('Source domain').selectOption(first.sourceDomain)
 await page.getByLabel('Role',{exact:true}).selectOption(first.jobRole)
 await page.getByLabel('Keyword').fill('___no_match___')
 await page.getByText('Clear filters').click()
 await page.setViewportSize({width:375,height:812})
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 console.log('browserMs',Math.round(performance.now()-overall)); console.log('passed mobile, filters, links, activity',runs,boards)
 }
} catch(e){console.log(e.name,e.code,e.name==="AssertionError"?e.message.slice(0,90):"",e.stack.split('\n').find(x=>x.includes('checkResearchUI.js')));process.exitCode=1}
finally{await browser?.close();await vite?.close();api?.close();await mongoose.disconnect();await db.stop()}
