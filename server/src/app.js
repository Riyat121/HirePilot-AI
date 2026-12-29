import authRoutes,{sessionMiddleware,authenticated} from './routes/authRoutes.js'
import deliveryRoutes from './routes/deliveryRoutes.js'
import { ownsRun } from './services/recruiterReplay.js'
import jobRoutes from './routes/jobRoutes.js'
import aiRoutes from './routes/aiRoutes.js'
import agentRoutes from './routes/agentRoutes.js'
import searchRoutes from './routes/searchRoutes.js'
import resumeRoutes from './routes/resumeRoutes.js'
import express from 'express'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import { env } from './config/env.js'
import healthRoutes from './routes/healthRoutes.js'
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js'

export function createApp(sessions=sessionMiddleware,guard=authenticated) {
const app = express()
if (process.env.TRUST_PROXY_HOPS==='1') app.set('trust proxy',1)

app.use(cors({ origin: (origin, done) => done(null, origin === env.corsOrigin), credentials:true }))
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

app.use('/api/health', healthRoutes)

app.use('/api', sessions)
app.use('/api/auth', authRoutes)
if (env.nodeEnv==='development') app.use('/api/ai',guard,aiRoutes)
else app.use('/api/ai',notFoundHandler)
app.use('/api',guard)
app.use('/api/agents', (req,res,next)=>{
  if (req.path==='/run' || ownsRun(req.body?.executionId,req.session.user.id)) return next()
  res.status(404).json({message:'Research session unavailable.'})
})
app.use('/api/agents',agentRoutes)
app.use('/api/mail',deliveryRoutes)
app.use('/api/resume', resumeRoutes)

app.use('/api/jobs', jobRoutes)
app.use('/api/search', searchRoutes)

// The hash-routed UI can share the API's host-only cookie on Render.
if (env.nodeEnv === 'production' && env.corsOrigin === env.oauthOrigin) {
  app.use(express.static(fileURLToPath(new URL('../../client/dist/', import.meta.url))))
}

app.use(notFoundHandler)
app.use(errorHandler)

return app
}
export default createApp()
