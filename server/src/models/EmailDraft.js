import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  userId:{type:String,index:true,immutable:true},
  approvalDigest:{type:String,select:false},
  deliveryStatus:{type:String,enum:['sending','sent','failed','uncertain']},
  deliveryStarted:Date,
  resumeId: { type: mongoose.Schema.Types.ObjectId, required:true, ref:'Resume' },
  jobId: { type:String, required:true },
  companyName:String, jobTitle:String, recipientEmail:String,
  recipientSource:{type:String,enum:['none','published','manual']},
  subject:String, body:String, portfolioUrl:String, githubUrl:String,
  attachment: { resumeId:mongoose.Schema.Types.ObjectId, name:String },
  generatedAt:Date, tone:String, requiredSubject:String, instructions:String,
  draftStatus:{type:String, enum:['generated','edited']},
  approvalStatus:{type:String, enum:['pending','approved','rejected']},
  revision:Number, groqTokens:Number,
}, {timestamps:true, bufferCommands:false})
schema.index({resumeId:1,jobId:1},{unique:true})
export default mongoose.model('EmailDraft',schema)
