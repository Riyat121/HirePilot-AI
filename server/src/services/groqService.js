import Groq, { APIConnectionError, APIConnectionTimeoutError } from 'groq-sdk'
import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import { env } from '../config/env.js'
import { AppError } from '../utils/AppError.js'

const options = z.object({
  systemPrompt: z.string().trim().max(8000).optional(),
  userPrompt: z.string().trim().min(1).max(32000),
  temperature: z.number().min(0).max(2).default(0.3),
  maxTokens: z.number().int().min(1).max(8192).default(1024),
})

function retryDelay(error, attempt) {
  const wait = error.headers?.get('retry-after')
  const required = !wait ? 0 : Number.isFinite(Number(wait))
    ? Number(wait) * 1000 : Date.parse(wait) - Date.now()
  return Math.max(required || 0, 500 * 2 ** attempt + Math.random() * 250)
}

function providerError(error) {
  if (error.status === 429) return new AppError('Groq rate limit reached. Try again later.', 429)
  if (error instanceof APIConnectionTimeoutError || [408, 504].includes(error.status)) {
    return new AppError('Groq request timed out.', 504)
  }
  if ([401, 403, 404].includes(error.status)) {
    return new AppError('Check the Groq credentials and model configuration.', 503)
  }
  if ([400, 422].includes(error.status)) return new AppError('Groq rejected the generation request.', 502)
  return new AppError('Groq is unavailable. Try again later.', 503)
}

async function requestCompletion(client, request, signal) {
  for (let attempt = 0; ; attempt++) {
    try {
      const completion = await client.chat.completions.create(request, { signal })
      return { completion, attempts: attempt + 1 }
    } catch (error) {
      signal?.throwIfAborted()
      const transient = error instanceof APIConnectionError || [408, 409, 429].includes(error.status) || error.status >= 500
      const delay = retryDelay(error, attempt)
      // Return early for long cooldowns rather than retrying before Retry-After.
      const retry = transient && attempt < 2 && delay <= 5000
      console.warn('[Groq] Request failed', { status: Number(error.status) || null, attempt: attempt + 1, retry })
      if (!retry) throw providerError(error)
      await sleep(delay, undefined, { signal })
    }
  }
}

// Pass a server-owned Zod object schema for strict JSON, or omit it for text.
export async function generateGroq({ schema, signal, onUsage, ...input }) {
  const parsed = options.safeParse(input)
  if (!parsed.success) throw new AppError('Check the prompts, temperature (0–2) and maxTokens (1–8192).', 400)
  if (!env.groqKey) throw new AppError('GROQ_API_KEY is not configured on the server.', 503)
  const { systemPrompt, userPrompt, temperature, maxTokens } = parsed.data
  const messages = []
  if (systemPrompt) messages.push({ role: 'system', content: systemPrompt })
  messages.push({ role: 'user', content: userPrompt })
  const request = {
    model: env.groqModel, messages, temperature, max_completion_tokens: maxTokens,
  }
  if (env.groqModel.startsWith('openai/gpt-oss-')) {
    request.reasoning_effort = 'low'
    request.include_reasoning = false
  }
  if (schema) {
    const { $schema, ...jsonSchema } = z.toJSONSchema(schema, { io: 'input' })
    request.response_format = {
      type: 'json_schema',
      json_schema: { name: 'structured_response', strict: true, schema: jsonSchema },
    }
  }

  const client = new Groq({ apiKey: env.groqKey, timeout: 15000, maxRetries: 0, logLevel: 'off' })
  const start = performance.now()
  const { completion, attempts } = await requestCompletion(client, request, signal)
  const choice = completion.choices?.[0]
  const usage = {
    promptTokens: completion.usage?.prompt_tokens ?? null,
    completionTokens: completion.usage?.completion_tokens ?? null,
    totalTokens: completion.usage?.total_tokens ?? null,
  }
  onUsage?.(usage)
  const metrics = { model: env.groqModel, usage, attempts, responseTimeMs: Math.round(performance.now() - start) }
  console.info('[Groq] Completion', metrics)
  if (choice?.finish_reason === 'length') throw new AppError('Token limit reached. Increase maxTokens.', 502)
  const content = choice?.message?.content
  if (choice?.finish_reason !== 'stop' || typeof content !== 'string' || !content.trim()) {
    throw new AppError('Groq returned an incomplete response.', 502)
  }
  let output = content.trim()
  if (schema) {
    try {
      output = schema.parse(JSON.parse(output))
    } catch {
      throw new AppError('Groq returned invalid structured output.', 502)
    }
  }
  return { output, ...metrics }
}
