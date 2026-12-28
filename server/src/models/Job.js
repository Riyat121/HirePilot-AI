import mongoose from 'mongoose'

const schema = new mongoose.Schema({
  title: String, company: String, location: String, experience: String, workMode: String,
  salary: String, description: String, requiredSkills: [String], postedAt: Date,
  expiresAt: Date, source: String, url: { type: String, required: true, unique: true },
  purgeAt: { type: Date, expires: 0 },
}, { timestamps: true, bufferCommands: false })

export default mongoose.model('Job', schema)
