import { emailWriting } from '../agents/emailWriting.js'
import { emailFirst } from '../agents/emailFirst.js'
import { mergeDiscovery } from '../services/discoveryMerge.js'
import { createScheduler } from '../tools/searchScheduler.js'
import { rememberJobs } from '../services/recruiterReplay.js'
import { recruiterInput } from '../services/recruiterEligibility.js'
import { researchRecruiters } from '../agents/recruiterResearch.js'
import { needsResearch, supplement } from '../agents/adaptiveResearch.js'
import { diagnostics } from '../services/sourcePerformance.js'
import { verifyJobs } from '../agents/jobVerification.js'
import { extractWebsites } from '../services/extraction/index.js'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { END, START, StateGraph } from '@langchain/langgraph'
import { env } from '../config/env.js'
import { loadResume } from '../tools/loadResume.js'
import { planQueries } from '../agents/queryPlanning.js'
import { createResearchAgent } from '../agents/jobResearch.js'
import { workflowInput, workflowState, resumeAnalysis, jobPreferences, failures } from '../state/workflowState.js'

const transientErrors = new Set([
  'MongoNetworkError', 'MongoNetworkTimeoutError', 'MongoServerSelectionError',
  'MongooseServerSelectionError', 'MongoOperationTimeoutError', 'MongoTopologyClosedError',
])

function event(step, action) {
  return { step, event: action, at: new Date().toISOString() }
}

function failed(state, code) {
  return {
    currentStep: 'initialize', status: 'failed', errors: [...state.errors, code],
    executionLogs: [...state.executionLogs, event('initialize', 'failed')],
  }
}

export function buildWorkflow({ read = loadResume, maxRetries = env.workflowMaxRetries, generate,
  search, settings = env.research } = {}) {
  const schedule = createScheduler(settings)
  const research = createResearchAgent({ search, settings, schedule })
  async function initialize(state,config) {
    let stored
    try {
      stored = await read(state.resumeId,config.configurable?.userId)
    } catch (error) {
      return failed(state, transientErrors.has(error?.name) ? 'DATABASE_UNAVAILABLE' : 'WORKFLOW_ERROR')
    }
    if (!stored) return failed(state, 'RESUME_NOT_FOUND')
    if (!stored.profile) return failed(state, 'ANALYSIS_MISSING')
    const profile = resumeAnalysis.safeParse(stored.profile)
    const preferences = jobPreferences.safeParse(stored.preferences)
    if (!profile.success || !preferences.success) return failed(state, 'INVALID_CONTEXT')
    return {
      resumeAnalysis: profile.data, jobPreferences: preferences.data,
      currentStep: 'initialize', status: 'running',
      completedSteps: [...state.completedSteps, 'initialize'],
      executionLogs: [...state.executionLogs, event('initialize', 'completed')],
    }
  }

  function route(state) {
    if (state.status === 'running') return ['jobFirst','emailFirst']
    const retryable = state.status === 'failed' && state.errors.at(-1) === 'DATABASE_UNAVAILABLE'
    return retryable && state.retryCount < maxRetries ? 'retry' : END
  }

  async function queryPlanning(state, config) {
    const progress = config.configurable?.onProgress
    progress?.('planning', { round: (state.researchStats?.rounds ?? 0) + 1 })
    const start = performance.now()
    try {
      const plan = await planQueries(state, { generate, signal: config.signal })
      progress?.('planned', { queries: plan.searchQueries, status: plan.agentStatus.status })
      return {
        ...plan, searchQueries: [...state.searchQueries, ...plan.searchQueries],
        currentStep: 'queryPlanning', status: 'running',
        completedSteps: [...state.completedSteps, 'queryPlanning'],
        executionLogs: [...state.executionLogs, event('queryPlanning', 'completed')],
      }
    } catch (error) {
      return {
        currentStep: 'queryPlanning', status: 'failed',
        errors: [...state.errors, error.statusCode === 422 ? 'INVALID_CONTEXT' : 'WORKFLOW_ERROR'],
        agentStatus: { status: 'failed', durationMs: Math.round(performance.now() - start), generated: 0, fallback: 0, attempts: 0 },
        executionLogs: [...state.executionLogs, event('queryPlanning', 'failed')],
      }
    }
  }

  async function jobResearch(state, config) {
    const { canReplan, ...update } = await research(state, { progress: config.configurable?.onProgress, signal: config.signal })
    const unavailable = update.researchStats.status === 'failed'
    const replan = canReplan && update.researchStats.status === 'insufficient' &&
      update.researchStats.rounds <= Math.min(2, settings.extraRounds)
    return {
      ...update,
      status: unavailable ? 'failed' : 'running',
      currentStep: replan ? 'queryPlanning' : 'jobResearch',
      errors: unavailable ? [...state.errors, 'SEARCH_UNAVAILABLE'] : state.errors,
      completedSteps: unavailable ? state.completedSteps : [...state.completedSteps, 'jobResearch'],
      executionLogs: [...state.executionLogs, event('jobResearch', unavailable ? 'failed' : 'completed')],
    }
  }

  async function websiteExtraction(state, config) {
    const result = await extractWebsites(state.searchResults, {
      progress: config.configurable?.onProgress, signal: config.signal,
    })
    return {
      ...result, currentStep: 'websiteExtraction', status: 'running',
      completedSteps: [...state.completedSteps, 'websiteExtraction'],
      executionLogs: [...state.executionLogs, event('websiteExtraction', 'completed')],
    }
  }

  async function jobVerification(state, config) {
    const result = await verifyJobs(state, {
      progress: config.configurable?.onProgress, signal: config.signal,
    })
    return {
      ...result, currentStep: 'jobVerification', status: 'completed',
      completedSteps: [...state.completedSteps, 'jobVerification'],
      executionLogs: [...state.executionLogs, event('jobVerification', 'completed')],
    }
  }

  async function adaptiveResearch(state,config) {
    const extra = await supplement(state,research,{progress:config.configurable?.onProgress,signal:config.signal})
    const failed = extra.adaptiveReport.outcome === 'failed'
    return {
      ...extra, currentStep:'adaptiveResearch',status:'completed',
      completedSteps:failed ? state.completedSteps : [...state.completedSteps,'adaptiveResearch'],
      executionLogs:[...state.executionLogs,event('adaptiveResearch',failed?'failed':'completed')],
    }
  }

  async function recruiterResearch(state,config) {
    const progress = config.configurable?.onProgress
    try {
      const result = await researchRecruiters(state,{signal:config.signal,progress})
      return {
        ...result,currentStep:'recruiterResearch',status:'completed',
        completedSteps:[...state.completedSteps,'recruiterResearch'],
        executionLogs:[...state.executionLogs,event('recruiterResearch','completed')],
      }
    } catch {
      config.signal?.throwIfAborted()
      console.warn('[RecruiterResearch] Research incomplete')
      return {
        verifiedJobs:recruiterInput(state.verifiedJobs).verifiedJobs,
        currentStep:'recruiterResearch',status:'completed',
        executionLogs:[...state.executionLogs,event('recruiterResearch','failed')],
      }
    }
  }

  async function retry(state) {
    await sleep(200 * 2 ** state.retryCount)
    return {
      currentStep: 'retry', status: 'running', retryCount: state.retryCount + 1,
      executionLogs: [...state.executionLogs, event('retry', 'retrying')],
    }
  }

  const jobs = new StateGraph(workflowState)
    .addNode('queryPlanning', queryPlanning)
    .addNode('jobResearch', jobResearch)
    .addNode('websiteExtraction', websiteExtraction)
    .addNode('jobVerification', jobVerification)
    .addEdge('websiteExtraction', 'jobVerification')
    .addNode('adaptiveResearch',adaptiveResearch)
    .addNode('recruiterResearch',recruiterResearch)
    .addConditionalEdges('jobVerification',state=>needsResearch(state)?'adaptiveResearch':'recruiterResearch',['adaptiveResearch','recruiterResearch'])
    .addEdge('adaptiveResearch','recruiterResearch')
    .addEdge('recruiterResearch',END)
    .addEdge(START, 'queryPlanning')
    .addConditionalEdges('queryPlanning', state => state.status === 'running' ? 'jobResearch' : END, ['jobResearch', END])
    .addConditionalEdges('jobResearch', state => state.status === 'failed' ? END :
      state.currentStep === 'queryPlanning' ? 'queryPlanning' : 'websiteExtraction', ['queryPlanning', 'websiteExtraction', END])
    .compile()

  // Keep loops internal to the job branch. The outer graph waits only at the join.
  async function jobFirst(state, config) {
    const start=performance.now()
    let result
    try {
      result=await jobs.invoke(state,{signal:config.signal,configurable:config.configurable})
    } catch {
      config.signal?.throwIfAborted()
      result={status:'failed',errors:['WORKFLOW_ERROR']}
    }
    const {emailBranch,...update}=result
    return {...update,strategyStats:{jobFirst:{durationMs:Math.round(performance.now()-start)}}}
  }
  async function announcements(state,config) {
    const emailBranch=await emailFirst(state,{signal:config.signal,progress:config.configurable?.onProgress,
      generate,search,settings,schedule})
    return {emailBranch}
  }
  return new StateGraph(workflowState)
    .addNode('initialize', initialize)
    .addNode('retry',retry)
    .addNode('jobFirst',jobFirst)
    .addNode('emailFirst',announcements)
    .addNode('mergeDiscovery',mergeDiscovery)
    .addEdge(START,'initialize')
    .addConditionalEdges('initialize',route,['retry','jobFirst','emailFirst',END])
    .addEdge(['jobFirst','emailFirst'],'mergeDiscovery')
    .addNode('emailWriting',emailWriting)
    .addEdge('mergeDiscovery','emailWriting')
    .addEdge('emailWriting',END)
    .addEdge('retry', 'initialize')
    .compile()
}

const workflow = buildWorkflow()

export async function runWorkflow(input, graph = workflow, { progress, signal, userId } = {}) {
  const executionId = randomUUID()
  const start = performance.now()
  const parsed = workflowInput.safeParse(input)
  let state
  if (!parsed.success) {
    state = { status: 'failed', errors: ['INVALID_INPUT'] }
  } else {
    try {
      progress?.('initializing')
      state = await graph.invoke({ executionId, resumeId: parsed.data.resumeId }, { runId: executionId, signal, configurable: { onProgress: progress,userId } })
    } catch {
      signal?.throwIfAborted()
      state = { status: 'failed', errors: ['WORKFLOW_ERROR'] }
    }
  }

  // Allowlist execution metadata. Never serialize graph state or caught exceptions.
  const success = state.status === 'completed'
  const code = success ? null : state.errors.at(-1)
  const [statusCode, message] = success ? [200] : failures[code]
  const summary = {
    executionId, status: state.status, durationMs: Math.round(performance.now() - start),
    completedSteps: state.completedSteps ?? [], retryCount: state.retryCount ?? 0,
    executionLogs: state.executionLogs ?? [], errors: state.errors,
  }
  if (success) {
    rememberJobs(executionId,state.verifiedJobs || [],state.recruiterContacts,state.resumeId,userId)
    progress?.('completed')
  }
  const sourceDiagnostics = diagnostics(state.extractionStats?.pages ?? [],state.verifiedJobs ?? [])
  if (sourceDiagnostics.length) console.info('[Sources]',JSON.stringify(sourceDiagnostics))
  console.info('[Workflow]', summary)
  return { statusCode, body: {
    success, ...summary, sourceDiagnostics, adaptiveReport:state.adaptiveReport, agentStatus: state.agentStatus ?? null,
    researchStats: state.researchStats ?? null, searchResults: state.searchResults ?? [],
    strategyStats:state.strategyStats,reviewContacts:state.reviewContacts ?? [],
    recruiterContacts:state.recruiterContacts ?? [], recruiterStats:state.recruiterStats ?? null,
    verifiedJobs: state.verifiedJobs ?? [], verificationStats: state.verificationStats ?? null,
    emailDrafts:state.emailDrafts ?? [], draftStats:state.draftStats,
    groqTokens: (state.draftStats?.groqTokens || 0) + (state.emailBranch?.stats?.groqTokens || 0) + (state.recruiterStats?.groqTokens || 0) + (state.planningTokens || 0) + (state.extractionStats?.groqTokens || 0) + (state.verificationStats?.groqTokens || 0),
    extractedJobs: state.extractedJobs ?? [], extractionStats: state.extractionStats ?? null,
    urls: (state.searchResults ?? []).map(result => result.url),
    searchQueries: state.searchQueries ?? [], ...(message && { message }),
  } }
}
