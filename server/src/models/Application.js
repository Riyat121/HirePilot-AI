import mongoose from 'mongoose'

// One durable reservation per account and vacancy, including across uploads.
export default mongoose.model('Application',new mongoose.Schema({
  _id:String,userId:{type:String,index:true},draftId:mongoose.Schema.Types.ObjectId,
  sender:String,recipient:String,subject:String,companyName:String,jobTitle:String,
  gmailMessageId:String,sentAt:Date,
  status:{type:String,enum:['sending','failed','sent','uncertain']},
},{timestamps:true,bufferCommands:false}))
