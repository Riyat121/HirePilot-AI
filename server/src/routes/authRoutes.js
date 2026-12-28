import { Router } from 'express'
import { randomBytes } from 'node:crypto'
import session from 'express-session'
import MongoStore from 'connect-mongo'
import mongoose from 'mongoose'
import { env } from '../config/env.js'
import { Account, configured, encrypt, decrypt, oauth, sendScope, testMode } from '../services/googleAccount.js'

const router=Router()
let sessions
const production=env.nodeEnv==='production'
const cookieName=production?'__Host-hirepilot':'hirepilot.sid'
const random=()=>randomBytes(32).toString('base64url')
export function sessionMiddleware(req,res,next) {
  res.set('Cache-Control','no-store')
  if (!configured() || mongoose.connection.readyState!==1) return next()
  sessions ??= session({
    name:cookieName,secret:process.env.SESSION_SECRET,
    store:MongoStore.create({client:mongoose.connection.getClient(),dbName:mongoose.connection.name}),
    cookie:{httpOnly:true,sameSite:env.sameSite,secure:production,maxAge:8*60*60*1000,path:'/'},
    saveUninitialized:false,resave:false,
  })
  sessions(req,res,next)
}

export function authenticated(req,res,next) {
  if (!req.session?.user) return res.status(401).json({message:'Sign in with Google.'})
  if (req.method!=='GET' && (req.get('origin')!==env.corsOrigin || req.get('X-HirePilot')!=='1')) {
    return res.status(403).json({message:'Untrusted request.'})
  }
  next()
}

router.get('/me',async(req,res)=>{
  const user=req.session?.user
  const connected=!!user && !!await Account.exists({_id:user.id,email:user.email,gmail:{$exists:true}})
  res.json({user:user?{email:user.email}:null,connected,configured:!!req.session,testMode:testMode()})
})

router.post('/logout',authenticated,(req,res)=>{
  req.session.destroy(error=>error?res.sendStatus(503):res.clearCookie(cookieName,{path:'/',secure:production,httpOnly:true,sameSite:env.sameSite}).json({success:true}))
})
router.post('/disconnect',authenticated,async(req,res)=>{
  const {id}=req.session.user
  const old=await Account.findOneAndUpdate({_id:id},{$unset:{gmail:1}}).select('+gmail')
  let revoked=true
  if (old?.gmail) {
    try { await oauth('gmail').revokeToken(decrypt(id,old.gmail).refresh_token) }
    catch { revoked=false }
  }
  res.json({success:true,revoked})
})

router.get('/:flow',async(req,res)=>{
  const {flow}=req.params
  if (!['google','gmail'].includes(flow)) return res.sendStatus(404)
  if (!req.session) return res.status(503).send('Configure Google OAuth and MongoDB first.')
  const gmail=flow==='gmail'
  if (gmail && !req.session.user) return res.sendStatus(401)
  const client=oauth(flow)
  const {codeVerifier,codeChallenge}=await client.generateCodeVerifierAsync()
  const state=random(),nonce=random()
  req.session.oauth={state,flow,nonce,codeVerifier,expires:Date.now()+600000}
  res.redirect(client.generateAuthUrl({
    state,nonce,code_challenge:codeChallenge,code_challenge_method:'S256',
    scope:['openid','email',...(gmail?[sendScope]:[])],
    ...(gmail?{access_type:'offline',prompt:'consent',login_hint:req.session.user.email}:{prompt:'select_account'}),
  }))
})

router.get('/:flow/callback',async(req,res)=>{
  const pending=req.session?.oauth
  res.set('Referrer-Policy','no-referrer')
  if (!pending || pending.flow!==req.params.flow || req.query.state!==pending.state || pending.expires<Date.now()) return res.sendStatus(403)
  delete req.session.oauth
  const gmail=pending.flow==='gmail'
  const failure=()=>res.redirect(env.corsOrigin+'/?oauth=failed')
  if (typeof req.query.code!=='string') return failure()
  try {
    const client=oauth(pending.flow)
    const {tokens}=await client.getToken({code:req.query.code,codeVerifier:pending.codeVerifier})
    const ticket=await client.verifyIdToken({idToken:tokens.id_token,audience:process.env.GOOGLE_CLIENT_ID})
    const {sub,email,email_verified,nonce}=ticket.getPayload()
    if (!sub || !email || !email_verified || nonce!==pending.nonce) return failure()
    if (gmail) {
      if (sub!==req.session.user?.id || email!==req.session.user.email || !tokens.refresh_token ||
        !tokens.scope?.split(' ').includes(sendScope)) return failure()
      const {refresh_token,access_token,expiry_date}=tokens
      await Account.updateOne({_id:sub},{$set:{gmail:encrypt(sub,{refresh_token,access_token,expiry_date})}})
      return res.redirect(env.corsOrigin+'/?oauth=connected')
    }
    await Account.updateOne({_id:sub},{$set:{email}},{upsert:true})
    await new Promise((resolve,reject)=>req.session.regenerate(err=>err?reject(err):resolve()))
    req.session.user={id:sub,email}
    res.redirect(env.corsOrigin+'/')
  } catch { return failure() }
})
export default router
