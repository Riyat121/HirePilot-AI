import { base } from './apiBase.js'
// Fetch supports POST bodies and cancellation on the same SSE connection.
export async function postStream(path, body, signal, onProgress) {
  const headers = { 'X-HirePilot':'1', Accept: 'text/event-stream' }
  if (typeof body === 'string') headers['Content-Type'] = 'application/json'
  const response = await fetch(base + path, {
    credentials:'include',method: 'POST', body, headers, signal,
  })
  if (!response.headers.get('content-type')?.includes('text/event-stream')) {
    const data = await response.json().catch(() => null)
    if (!response.ok || !data) return { success: false, message: data?.message || 'Service unavailable. Please retry.' }
    return data
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) throw new Error('Incomplete stream')
      buffer += value
      const frames = buffer.split(/\r?\n\r?\n/)
      buffer = frames.pop()
      for (const frame of frames) {
        const lines = frame.split(/\r?\n/)
        const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim()
        if (!event) continue
        const data = JSON.parse(lines.filter(line => line.startsWith('data:')).map(line => line.slice(5)).join('\n'))
        if (event === 'progress') onProgress(data)
        if (event === 'result' || event === 'failure') return data
      }
    }
  } finally {
    reader.cancel().catch(() => {})
  }
}
