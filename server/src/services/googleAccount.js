import { OAuth2Client } from 'google-auth-library'
import mongoose from 'mongoose'
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'

export const Account=mongoose.model('Account',new mongoose.Schema({
  _id:String,email:{type:String,required:true},gmail:{type:String,select:false},
},{timestamps:true}))
export const sendScope='https://www.googleapis.com/auth/gmail.send'
export const testMode=()=>process.env.GMAIL_TEST_MODE!=='false'
export function authConfigurationIssues() {
  const issues=[]
  for (const name of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','SESSION_SECRET','GMAIL_TOKEN_KEY']) {
    if (!process.env[name]?.trim()) issues.push(name+' missing')
  }
  if (process.env.SESSION_SECRET?.trim() && process.env.SESSION_SECRET.length<32) issues.push('SESSION_SECRET too short')
  if (process.env.GMAIL_TOKEN_KEY?.trim() && Buffer.from(process.env.GMAIL_TOKEN_KEY,'base64').length!==32) issues.push('GMAIL_TOKEN_KEY invalid length')
  return issues
}
export const configured=()=>authConfigurationIssues().length===0

export function oauth(flow) {
  const base=process.env.OAUTH_BASE_URL || 'http://localhost:'+env.port
  return new OAuth2Client(process.env.GOOGLE_CLIENT_ID,process.env.GOOGLE_CLIENT_SECRET,
    base+'/api/auth/'+flow+'/callback')
}

function key() {
  const bytes=Buffer.from(process.env.GMAIL_TOKEN_KEY||'','base64')
  if (bytes.length!==32) throw new Error('Invalid token key')
  return bytes
}

export function encrypt(id,tokens) {
  const iv=randomBytes(12)
  const cipher=createCipheriv('aes-256-gcm',key(),iv)
  cipher.setAAD(Buffer.from(id))
  const data=Buffer.concat([cipher.update(JSON.stringify(tokens)),cipher.final()])
  return Buffer.concat([iv,cipher.getAuthTag(),data]).toString('base64')
}

export function decrypt(id,value) {
  const bytes=Buffer.from(value,'base64')
  const cipher=createDecipheriv('aes-256-gcm',key(),bytes.subarray(0,12))
  cipher.setAAD(Buffer.from(id))
  cipher.setAuthTag(bytes.subarray(12,28))
  return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString())
}

// Refresh before dispatch. Pass a bearer header alone so the library cannot
// replay messages.send on an auth error or a lost response.
export async function gmailTransport(user,createClient) {
  const account=await Account.findOne({_id:user.id,email:user.email}).select('+gmail')
  if (!account?.gmail) throw new AppError('Connect Gmail first.',409)
  const tokens=decrypt(user.id,account.gmail)
  const client=oauth('gmail')
  client.setCredentials(tokens)
  const {token}=await client.getAccessToken()
  if (!token) throw new Error('Reconnect Gmail')
  const current={...tokens,...client.credentials}
  const changed=await Account.updateOne({_id:user.id,gmail:account.gmail},{$set:{gmail:encrypt(user.id,current)}})
  if (!changed.matchedCount) throw new Error('Gmail connection changed')
  const gmail=createClient ? createClient() : (await import('googleapis')).google.gmail('v1')
  return async raw=>{
    const {data}=await gmail.users.messages.send({userId:'me',requestBody:{raw}},
      {headers:{Authorization:'Bearer '+token},timeout:30000,retry:false})
    return data.id
  }
}
