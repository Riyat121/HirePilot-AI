// Opt in with Accept: text/event-stream. Ordinary API clients retain JSON and HTTP status codes.
export async function withProgress(req, res, operation) {
  const streaming = req.get('accept')?.includes('text/event-stream')
  const controller = new AbortController()
  const cancel = () => { if (!res.writableEnded) controller.abort() }
  res.once('close', cancel)

  let heartbeat
  function send(event, data) {
    if (controller.signal.aborted) return
    if (!res.headersSent) {
      res.set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      })
      res.flushHeaders()
      heartbeat = setInterval(() => {
        if (!controller.signal.aborted && !res.writableEnded) res.write(': keepalive\n\n')
      }, 15000)
      heartbeat.unref()
    }
    res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')
  }

  const progress = (step, details = {}) => {
    if (streaming) send('progress', { step, at: new Date().toISOString(), ...details })
  }
  try {
    const { statusCode, body } = await operation({ progress, signal: controller.signal })
    if (controller.signal.aborted) return
    if (!streaming || !res.headersSent) return res.status(statusCode).json(body)
    send(body.success ? 'result' : 'failure', body)
    res.end()
  } catch (error) {
    if (controller.signal.aborted) return
    if (!res.headersSent) throw error
    send('failure', { success: false, message: error.isOperational ? error.message : 'Processing failed. Please retry.' })
    res.end()
  } finally {
    clearInterval(heartbeat)
    res.off('close', cancel)
  }
}
