import { createHash } from 'node:crypto'
import { env } from '../config/env.js'
import ResumeAnalysis from '../models/ResumeAnalysis.js'
import { analyzeResume } from './geminiService.js'

const pending = new Map()

async function findOrAnalyze(id, text) {
  if (await ResumeAnalysis.exists({ _id: id })) return id
  const profile = await analyzeResume(text)
  await ResumeAnalysis.updateOne({ _id: id }, {
    $setOnInsert: { profile, model: env.geminiModel },
  }, { upsert: true })
  return id
}

export function getAnalysisId(text,userId) {
  const id = createHash('sha256').update(JSON.stringify(['v1', userId, env.geminiModel, text])).digest('hex')
  if (!pending.has(id)) {
    pending.set(id, findOrAnalyze(id, text).finally(() => pending.delete(id)))
  }
  return pending.get(id)
}
