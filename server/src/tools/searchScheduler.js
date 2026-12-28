import { setTimeout as sleep } from 'node:timers/promises'

// A single queue shares the limit across simultaneous workflows and retry attempts.
export function createScheduler({ concurrency, delayMs }) {
  const queue = []
  let active = 0
  let nextStart = 0

  function dispatch() {
    while (active < concurrency && queue.length) {
      const { run, resolve, reject } = queue.shift()
      active++
      const now = performance.now()
      const start = Math.max(now, nextStart)
      nextStart = start + delayMs
      sleep(Math.ceil(start - now)).then(run).then(resolve, reject).finally(() => {
        active--
        dispatch()
      })
    }
  }

  return run => new Promise((resolve, reject) => {
    queue.push({ run, resolve, reject })
    dispatch()
  })
}
