import mongoose from 'mongoose'

const cache = new mongoose.Schema({
  _id: String,
  listings: [mongoose.Schema.Types.Mixed],
  expiresAt: { type: Date, expires: 0, required: true },
}, { bufferCommands: false, versionKey: false })

export default mongoose.model('JobSearchCache', cache)

export const SearchUsage = mongoose.model('SearchUsage', new mongoose.Schema({
  _id: String, requests: Number,
}, { bufferCommands: false, versionKey: false }))
