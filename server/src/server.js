import app from './app.js'
import { authConfigurationIssues } from './services/googleAccount.js'
import { env } from './config/env.js'
import { connectDatabase } from './config/db.js'
import mongoose from 'mongoose'

const startServer = async () => {
  const issues=authConfigurationIssues()
  if (!env.mongoUri) issues.push('MONGODB_URI missing')
  if (issues.length) console.warn('[Sign-in] Configuration issues:',issues.join(', '))
  const server = app.listen(env.port, () => {
    console.log(`HirePilot server running on port ${env.port}`)
  })

  try {
    await connectDatabase()
  } catch (error) {
    console.error('Database connection failed',error.name)
  }

  const shutdown = () => {
    server.close(async () => {
      await mongoose.disconnect()
      process.exit(0)
    })
  }
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
}

startServer()
