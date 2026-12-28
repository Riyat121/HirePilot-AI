import express from 'express'
import { chromium } from 'playwright-core'
import { createServer } from '../../client/node_modules/vite/dist/node/index.js'
import { resolve } from 'node:path'
import { deliveryRoutes } from '../src/routes/deliveryRoutes.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID,randomBytes } from 'node:crypto'
import mongoose from 'mongoose'
import { MongoMemoryServer } from 'mongodb-memory-server'
import { once } from 'node:events'
import { OAuth2Client } from 'google-auth-library'
import app from '../src/app.js'
import Resume from '../src/models/Resume.js'
import Draft from '../src/models/EmailDraft.js'
import Application from '../src/models/Application.js'
import { inspectJob } from '../src/services/recruiterEligibility.js'
import { rememberJobs } from '../src/services/recruiterReplay.js'
import { processDraft } from '../src/controllers/draftController.js'
import { prepare,deliver } from '../src/services/delivery.js'
import { Account,gmailTransport,encrypt,decrypt } from '../src/services/googleAccount.js'
import { env } from '../src/config/env.js'
import { instructionsFor } from '../src/services/draftWriter.js'

Object.assign(process.env,{GMAIL_TEST_MODE:'true',GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-secret',
  GMAIL_TOKEN_KEY:randomBytes(32).toString('base64'),SESSION_SECRET:randomBytes(48).toString('hex')})
const user={id:'owner',email:'owner@example.org'}
const pdf=Buffer.from('%PDF-1.7\nfixture\n%%EOF')
async function fixture(overrides={},contact) {
  const job=inspectJob({title:'Engineer',company:'Example',sourceUrl:'https://example.org/jobs/'+randomUUID(),
    verificationStatus:'matched',eligibilityStatus:'eligible',location:'India',...overrides})
  const resumeId=String(new mongoose.Types.ObjectId())
  const executionId=randomUUID()
  await Resume.collection.insertOne({_id:new mongoose.Types.ObjectId(resumeId),userId:user.id,locations:['India'],
    portfolio:'https://example.org/portfolio',file:{name:'resume.pdf',mimeType:'application/pdf',data:pdf}})
  rememberJobs(executionId,[job],contact?[{...contact,jobId:job.jobId}]:[],resumeId,user.id)
  const key={executionId,jobId:job.jobId}
  const draft=await Draft.create({resumeId,userId:user.id,attachment:{resumeId,name:'resume.pdf'},jobId:job.jobId,
    recipientEmail:user.email,recipientSource:'manual',companyName:job.company,jobTitle:job.title,
    subject:'My application',body:'See https://example.org/portfolio',revision:1,approvalStatus:'pending'})
  return {key,draft,resumeId}
}
async function approved(overrides={}) {
  const data=await fixture(overrides)
  const response=await processDraft({...data.key,action:'approve',revision:1},{})
  assert.equal(response.statusCode,200)
  const input={...data.key,revision:2}
  const {digest,warning,details}=await prepare(user,input)
  return {...data,input,confirmation:{digest,warning,details,sender:user.email}}
}

test('Google sessions and delivery with mocked Google responses only',async t=>{
  const db=await MongoMemoryServer.create()
  await mongoose.connect(db.getUri())
  const server=app.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{server.close();await mongoose.disconnect();await db.stop()})
  const base='http://127.0.0.1:'+server.address().port+'/api'
  await t.test('sign-in binds verified identity, rotates session and checks state and CSRF',async()=>{
    const login=await fetch(base+'/auth/google',{redirect:'manual'})
    const cookie=login.headers.get('set-cookie').split(';')[0]
    const params=new URL(login.headers.get('location')).searchParams
    assert.ok(params.get('code_challenge'))
    assert.equal((await fetch(base+'/auth/google/callback?state=wrong',{headers:{cookie}})).status,403)
    t.mock.method(OAuth2Client.prototype,'getToken',async()=>({tokens:{id_token:'test'}}))
    t.mock.method(OAuth2Client.prototype,'verifyIdToken',async()=>({getPayload:()=>({sub:user.id,email:user.email,email_verified:true,nonce:params.get('nonce')})}))
    const callback=await fetch(base+'/auth/google/callback?state='+params.get('state')+'&code=test',{headers:{cookie},redirect:'manual'})
    const fresh=callback.headers.get('set-cookie').split(';')[0]
    assert.notEqual(fresh,cookie)
    assert.equal((await (await fetch(base+'/auth/me',{headers:{cookie:fresh}})).json()).user.email,user.email)
    const post=(path,body,headers={})=>fetch(base+path,{method:'POST',headers:{cookie:fresh,'Content-Type':'application/json',...headers},body:JSON.stringify(body)})
    assert.equal((await post('/mail/send',{confirmed:true})).status,403)
    const headers={origin:env.corsOrigin,'X-HirePilot':'1'}
    assert.equal((await post('/mail/send',{confirmed:true},headers)).status,409)
    assert.equal((await post('/agents/run',{resumeId:String(new mongoose.Types.ObjectId())},headers)).status,404)
    const cipher=encrypt(user.id,{refresh_token:'private-token'})
    assert.ok(!cipher.includes('private-token'))
    assert.equal(decrypt(user.id,cipher).refresh_token,'private-token')
    assert.throws(()=>decrypt('different-user',cipher))
  })
  await t.test('refresh rotates encrypted credentials and dispatch uses the Gmail send API without retries',async t=>{
    const credentials=encrypt(user.id,{access_token:'old',refresh_token:'offline',expiry_date:1})
    await Account.updateOne({_id:user.id},{$set:{gmail:credentials}})
    t.mock.method(OAuth2Client.prototype,'getAccessToken',async function(){
      assert.equal(this.credentials.refresh_token,'offline')
      this.credentials.access_token='new'
      return {token:'new'}
    })
    const send=async(params,options)=>{
      assert.equal(params.userId,'me')
      assert.equal(params.requestBody.raw,'encoded-message')
      assert.equal(options.retry,false)
      assert.equal(options.headers.Authorization,'Bearer new')
      return {data:{id:'mock-refresh-id'}}
    }
    const dispatch=await gmailTransport(user,()=>({users:{messages:{send}}}))
    assert.equal(await dispatch('encoded-message'),'mock-refresh-id')
    const saved=await Account.findById(user.id).select('+gmail')
    assert.notEqual(saved.gmail,credentials)
    assert.equal(decrypt(user.id,saved.gmail).access_token,'new')
  })
  await t.test('one submission across concurrent clicks with exact PDF and approved content',async()=>{
    const {input,confirmation}=await approved()
    let sends=0
    const mock=async()=>async raw=>{
      sends++
      const message=Buffer.from(raw,'base64url').toString()
      assert.match(message,/To: owner@example.org/)
      assert.match(message,/Subject: My application/)
      assert.ok(message.includes(pdf.toString('base64')))
      assert.ok(message.includes('https://example.org/portfolio'))
      return 'mock-id'
    }
    const outcomes=await Promise.allSettled([1,2].map(()=>deliver(user,input,confirmation,mock)))
    assert.equal(sends,1)
    assert.equal(outcomes.filter(o=>o.value?.status==='sent').length,1)
    const saved=await Application.findOne({gmailMessageId:'mock-id'})
    assert.ok(saved.sentAt)
    assert.equal(saved.recipient,user.email)
    await assert.rejects(deliver(user,input,confirmation,mock))
  })
  const review={verificationStatus:'needs_review',eligibilityStatus:'unknown',roleRelevance:1,
    verificationReasons:['Unknown experience','Unknown work mode']}
  await t.test('draft approval alone cannot confirm unresolved eligibility',async()=>{
    const {input,confirmation}=await approved(review)
    assert.deepEqual(confirmation.details,review.verificationReasons)
    const mock=async()=>{assert.fail('No dispatch permitted')}
    await assert.rejects(deliver(user,input,confirmation,mock),/Confirm all unresolved/)
    await assert.rejects(deliver(user,input,{...confirmation,details:[],reviewConfirmed:true},mock),/details changed/)
    for(const reason of ['Required skills absent from resume','Confirm role relevance','Unknown issue','Check employment type: Internship']){
      const {key}=await fixture({...review,verificationReasons:['Unknown experience',reason]})
      await assert.rejects(prepare(user,{...key,revision:1}),/cannot override/)
    }
  })
  for(const kind of ['matched','needs_review']) await t.test(kind+' browser confirmation and mocked receipt',async t=>{
    const overrides=kind==='matched'?{}:review
    const {input}=await approved(overrides)
    const draft=await Draft.findOne({jobId:input.jobId}).lean()
    const isolated=express()
    let calls=0
    const session={user,save:callback=>callback()}
    isolated.use(express.json(),(req,res,next)=>{req.session=session;next()})
    isolated.get('/api/auth/me',(req,res)=>res.json({user,connected:true,testMode:true}))
    isolated.use('/api/mail',deliveryRoutes(async()=>async()=>{ calls++;return 'browser-mock' }))
    const api=isolated.listen(0,'127.0.0.1')
    await once(api,'listening')
    t.after(()=>api.close())
    const vite=await createServer({root:resolve('../client'),mode:'test',
      server:{host:'127.0.0.1',hmr:false,port:0,proxy:{'/api':'http://127.0.0.1:'+api.address().port}},
      plugins:[{name:'isolated-mail',enforce:'pre',transform(code,id){
        if(id.endsWith('/src/App.jsx')) return "import {AccountGate,AccountMenu} from './Account.jsx'; import {Drafts} from './Drafts.jsx'; export default function App(){return <AccountGate><AccountMenu/><Drafts result={window.saved}/></AccountGate>}"
      }}]})
    t.after(()=>vite.close())
    await vite.listen()
    const browser=await chromium.launch({channel:'chrome'})
    t.after(()=>browser.close())
    const page=await browser.newPage()
    page.setDefaultTimeout(12000)
    await page.addInitScript(data=>window.saved=data,JSON.parse(JSON.stringify({executionId:input.executionId,emailDrafts:[draft],
      verifiedJobs:[{jobId:input.jobId,verificationStatus:'matched',eligibilityStatus:'eligible',...overrides}]})))
    await page.goto('http://127.0.0.1:'+vite.httpServer.address().port)
    const click=name=>page.getByRole('button',{name,exact:true}).click()
    await click('Send Email')
    const dialog=page.getByRole('dialog')
    await dialog.waitFor()
    assert.match(await dialog.innerText(),/resume.pdf/)
    assert.match(await dialog.innerText(),/owner@example.org/)
    assert.match(await dialog.innerText(),/Manually entered address/)
    if(kind==='needs_review'){
      assert.match(await dialog.innerText(),/Unknown experience/)
      assert.equal(await dialog.getByText('Confirm and send').isDisabled(),true)
      const blocked=await page.request.post('http://127.0.0.1:'+api.address().port+'/api/mail/send',
        {data:{token:session.confirmation.token,confirmed:true}})
      assert.equal(blocked.status(),409)
      await dialog.getByRole('checkbox').check()
    }
    await click('Cancel')
    assert.equal(calls,0)
    await click('Send Email')
    if(kind==='needs_review'){
      const check=dialog.getByRole('checkbox')
      assert.equal(await check.isChecked(),false)
      await check.check()
    }
    await click('Confirm and send')
    await page.getByText('Sent',{exact:true}).waitFor()
    await click('Sent Applications')
    await dialog.getByText('Example',{exact:false}).first().waitFor()
    assert.equal(calls,1)
  })
  await t.test('uncertain delivery cannot be replayed, explicit failure can be reconfirmed',async()=>{
    for(const status of ['uncertain','failed']){
      const {input,confirmation}=await approved()
      const mock=async()=>async()=>{throw status==='failed'?{response:{status:403}}:new Error('timeout')}
      assert.equal((await deliver(user,input,confirmation,mock)).status,status)
      if(status==='uncertain') await assert.rejects(prepare(user,input))
      else assert.ok(await prepare(user,input))
    }
  })
  await t.test('owner, attachment, test address, changes and eligibility are enforced',async()=>{
    const {input,resumeId,key}=await approved()
    await assert.rejects(prepare({...user,id:'other'},input))
    await Resume.updateOne({_id:resumeId},{$set:{'file.data':Buffer.from('changed')}})
    await assert.rejects(prepare(user,input),/changed/)
    assert.equal((await Draft.findOne({jobId:key.jobId})).approvalStatus,'pending')
    const another=await approved()
    const edited=await processDraft({...another.key,revision:2,action:'save',recipientEmail:'other@example.org',
      subject:'Updated',body:'Updated https://example.org/portfolio'},{})
    assert.equal(edited.body.draft.approvalStatus,'pending')
    await processDraft({...another.key,revision:3,action:'approve'},{})
    await assert.rejects(prepare(user,{...another.key,revision:4}),/Test mode/)
    for(const bad of [{deadline:'2000-01-01'},{verificationStatus:'suspicious'},{eligibilityStatus:'ineligible'},
      {evidence:{portal:{excerpt:'Portal only'}}},{allowedCountries:['US']}]) {
      const f=await fixture(bad)
      await processDraft({...f.key,action:'approve',revision:1},{})
      await assert.rejects(prepare(user,{...f.key,revision:2}))
    }
    const line='Send your CV with subject: Engineer'
    assert.equal(instructionsFor({description:line,evidence:{recruitmentEmail:{excerpt:line}}},{evidence:line}).instructions,line)
  })
})
