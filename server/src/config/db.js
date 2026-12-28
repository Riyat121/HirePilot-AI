import mongoose from 'mongoose'
import { env } from './env.js'

export const connectDatabase = async () => {
  if (!env.mongoUri) {
    throw new Error('MONGODB_URI is not configured')
  }

  await mongoose.connect(env.mongoUri)
  console.log('MongoDB connected')
}

export const getDatabaseStatus = async () => {
  if (mongoose.connection.readyState !== 1) {
    return { connected: false, readyState: mongoose.connection.readyState }
  }

  await mongoose.connection.db.admin().ping()
  return { connected: true, readyState: mongoose.connection.readyState }
}
