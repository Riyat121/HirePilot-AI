import dotenv from 'dotenv'
import { fileURLToPath } from 'node:url'

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) })

function integer(name, fallback, min, max) {
  const value = Number(process.env[name])
  return Number.isInteger(value) && value >= min && value <= max ? value : fallback
}

const production = process.env.NODE_ENV === 'production'
function publicOrigin(name, fallback) {
  const value = process.env[name]?.trim().replace(/\/+$/, '') || (production ? '' : fallback)
  const url = URL.parse(value)
  if (!url || url.origin !== value || !['http:', 'https:'].includes(url.protocol) ||
      (production && url.protocol !== 'https:')) throw new Error('Invalid or missing origin: ' + name)
  return value
}

export const env = {
  emailFirst: {
    queries: integer('EMAIL_FIRST_QUERIES', 6, 1, 20),
    pages: integer('EMAIL_FIRST_PAGES', 14, 1, 40),
    budgetMs: integer('EMAIL_FIRST_BUDGET_MS', 55000, 5000, 100000),
    maxAgeDays: integer('EMAIL_FIRST_MAX_AGE_DAYS', 30, 1, 180),
  },
  recruiter: {
    concurrency: integer('RECRUITER_CONCURRENCY',2,1,4),
    queries: integer('RECRUITER_QUERIES',6,1,10),
    pages: integer('RECRUITER_PAGES',5,1,10),
    webRequests: integer('RECRUITER_WEB_REQUESTS',16,2,40),
    companyMs: integer('RECRUITER_COMPANY_MS',40000,3000,60000),
    budgetMs: integer('RECRUITER_BUDGET_MS',80000,5000,120000),
    cacheMs: integer('RECRUITER_CACHE_MS',600000,0,3600000),
  },
  adaptive: {
    minMatches: integer('ADAPTIVE_MIN_MATCHES', 2, 0, 20),
    minRelevant: integer('ADAPTIVE_MIN_RELEVANT', 8, 0, 50),
    queries: integer('ADAPTIVE_QUERIES', 6, 0, 12),
    pages: integer('ADAPTIVE_PAGES', 12, 1, 30),
    requests: integer('ADAPTIVE_WEB_REQUESTS', 30, 1, 100),
    budgetMs: integer('ADAPTIVE_BUDGET_MS', 25000, 1000, 60000),
  },
  verification: {
    weights: {
      role: integer('MATCH_ROLE_WEIGHT',35,0,100),
      skills: integer('MATCH_SKILLS_WEIGHT',25,0,100),
      experience: integer('MATCH_EXPERIENCE_WEIGHT',20,0,100),
      location: integer('MATCH_LOCATION_WEIGHT',10,0,100),
      workMode: integer('MATCH_MODE_WEIGHT',10,0,100),
    },
    threshold: integer('MATCH_THRESHOLD',70,1,100),
    groqCalls: integer('VERIFICATION_GROQ_CALLS',2,0,5),
  },
  extraction: {
    concurrency: integer('EXTRACTION_CONCURRENCY', 4, 1, 8),
    delayMs: integer('EXTRACTION_DELAY_MS', 1200, 500, 10000),
    timeoutMs: integer('EXTRACTION_TIMEOUT_MS', 8000, 1000, 30000),
    retries: integer('EXTRACTION_RETRIES', 1, 0, 2),
    maxPages: integer('EXTRACTION_MAX_PAGES', 65, 1, 150),
    depth: integer('EXTRACTION_DEPTH', 1, 0, 2),
    links: integer('EXTRACTION_LINKS_PER_PAGE', 4, 0, 15),
    budgetMs: integer('EXTRACTION_BUDGET_MS', 100000, 5000, 180000),
    groqCalls: integer('EXTRACTION_GROQ_CALLS', 3, 0, 10),
    browserHosts: (process.env.EXTRACTION_BROWSER_HOSTS || '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
  },
  research: {
    concurrency: integer('RESEARCH_CONCURRENCY', 3, 1, 8),
    delayMs: integer('RESEARCH_DELAY_MS', 1200, 0, 5000),
    engines: (process.env.RESEARCH_ENGINES || 'duckduckgo,google cse,yahoo,bing').split(',').map(s => s.trim()).filter(Boolean),
    timeoutMs: integer('RESEARCH_TIMEOUT_MS', 12000, 1000, 30000),
    retries: integer('RESEARCH_RETRIES', 1, 0, 3),
    target: integer('RESEARCH_TARGET', 50, 1, 500),
    extraRounds: integer('RESEARCH_EXTRA_ROUNDS', 2, 0, 2),
  },
  nodeEnv: process.env.NODE_ENV || 'development',
  workflowMaxRetries: /^[0-5]$/.test(process.env.WORKFLOW_MAX_RETRIES) ? Number(process.env.WORKFLOW_MAX_RETRIES) : 2,
  groqKey: process.env.GROQ_API_KEY?.trim(),
  groqModel: process.env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b',
  geminiKey: process.env.GEMINI_API_KEY?.trim(),
  geminiModel: process.env.GEMINI_MODEL?.trim(),
  serpKey: process.env.SERPAPI_API_KEY?.trim(),
  serpCacheHours: Math.max(1, Math.min(72, Number(process.env.SERPAPI_CACHE_HOURS) || 12)),
  serpPages: Math.max(1, Math.min(3, Math.floor(Number(process.env.SERPAPI_MAX_PAGES) || 1))),
  serpLimit: Math.max(0, Math.floor(Number(process.env.SERPAPI_MONTHLY_LIMIT ?? 250) || 0)),
  greenhouse: process.env.GREENHOUSE_BOARDS ?? 'okta:Okta,rubrik:Rubrik,twilio:Twilio,stripe:Stripe,pay2dc:PayPay India',
  lever: process.env.LEVER_BOARDS ?? 'meesho:Meesho,jumpcloud:JumpCloud,zeta:Zeta,coupa:Coupa',
  ashby: process.env.ASHBY_BOARDS ?? 'sarvam:Sarvam,openai:OpenAI,level-ai:Level AI,certa:Certa',
  searxngUrl: process.env.SEARXNG_URL?.trim() || (production ? '' : 'http://127.0.0.1:8080'),
  port: Number(process.env.PORT) || 5000,
  mongoUri: process.env.MONGODB_URI,
  corsOrigin: publicOrigin('CORS_ORIGIN', 'http://localhost:5173'),
  oauthOrigin: publicOrigin('OAUTH_BASE_URL', 'http://localhost:' + (process.env.PORT || 5000)),
  sameSite: production && process.env.COOKIE_SAME_SITE === 'none' ? 'none' : 'lax',
}
