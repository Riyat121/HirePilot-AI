import mongoose from 'mongoose'
import { runWorkflow } from '../src/workflows/hirePilot.js'
import { env } from '../src/config/env.js'

const resumeId = process.argv[2]
if (!/^[a-f\d]{24}$/i.test(resumeId || '')) throw new Error('Provide an analyzed resume ID.')
try {
  await mongoose.connect(env.mongoUri, { autoCreate:false, autoIndex:false, serverSelectionTimeoutMS:10000 })
  let previews = 0
  const { body } = await runWorkflow({resumeId}, undefined, {
    progress(step) { if (step === 'opportunity') previews++ },
  })
  const { status, durationMs, strategyStats, verificationStats, recruiterStats, groqTokens } = body
  console.log(JSON.stringify({status,durationMs,strategyStats,verificationStats,recruiterStats,groqTokens,previews},null,2))
  if (status !== 'completed') process.exitCode = 1
} catch (error) {
  console.error('Benchmark failed',error.name)
  process.exitCode = 1
} finally {
  await mongoose.disconnect()
}
