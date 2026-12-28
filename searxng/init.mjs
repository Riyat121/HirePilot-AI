import { randomBytes } from 'node:crypto'
import { writeFileSync } from 'node:fs'

try {
  writeFileSync(new URL('.env', import.meta.url), 'SEARXNG_SECRET=' + randomBytes(32).toString('hex') + '\n', {
    mode: 0o600, flag: 'wx',
  })
  console.log('Created local SearXNG secret.')
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('Keeping existing local SearXNG configuration.')
}
