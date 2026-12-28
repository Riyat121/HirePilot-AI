import { Router } from 'express'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import Application from '../models/Application.js'
import { deliver,prepare } from '../services/delivery.js'

export function deliveryRoutes(transport) {
const router=Router()
const input=z.strictObject({executionId:z.uuid(),jobId:z.string().regex(/^[a-f0-9]{64}$/),revision:z.number().int().positive()})
router.post('/preview',async(req,res)=>{
  const request=input.safeParse(req.body)
  if (!request.success) return res.sendStatus(400)
  const {summary,digest,details,warning}=await prepare(req.session.user,request.data)
  const token=randomUUID()
  req.session.confirmation={token,digest,details,warning,sender:summary.sender,request:request.data,expires:Date.now()+120000}
  res.json({summary,token,details,warning})
})
router.post('/send',async(req,res)=>{
  const confirmation=req.session.confirmation
  if (!confirmation || confirmation.token!==req.body?.token || req.body.confirmed!==true || confirmation.expires<Date.now())
    return res.status(409).json({message:'Open the confirmation dialog again.'})
  if (confirmation.details?.length && req.body.reviewConfirmed!==true)
    return res.status(409).json({message:'Confirm the unresolved eligibility details before sending.'})
  delete req.session.confirmation
  await new Promise((resolve,reject)=>req.session.save(err=>err?reject(err):resolve()))
  res.json(await deliver(req.session.user,confirmation.request,{...confirmation,reviewConfirmed:req.body.reviewConfirmed===true},transport))
})
router.get('/sent',async(req,res)=>{
  const applications=await Application.find({userId:req.session.user.id})
    .select('-userId').sort({updatedAt:-1}).limit(100).lean()
  for (const row of applications) {
    if (row.status==='sending' && Date.now()-row.updatedAt.getTime()>120000) row.status='uncertain'
  }
  res.json({applications})
})
return router
}
export default deliveryRoutes()
