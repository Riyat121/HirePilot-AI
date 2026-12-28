import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  _id: String,
  model: { type: String, required: true },
  profile: { type: mongoose.Schema.Types.Mixed, required: true, select: false },
}, { timestamps: true, bufferCommands: false })

export default mongoose.model('ResumeAnalysis', schema)
