import { load } from 'cheerio'
import { readPublic, webUrl } from './access.js'

// Each run shares one Chrome process. Render offline with a fresh context per page.
// Preload only permitted same-origin scripts, never proxy arbitrary browser requests.
export function createRenderer() {
  let browser
  async function launch() {
    const { chromium } = await import('playwright-core')
    return chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', chromiumSandbox: true, timeout: 10000,
      args: ['--host-resolver-rules=MAP * ~NOTFOUND', '--disable-background-networking', '--disable-quic',
        '--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--proxy-server=http://127.0.0.1:0'] })
  }
  async function render({ body, url }, signal) {
    const scripts = new Map()
    const $ = load(body)
    for (const el of $('script[src]').toArray().slice(0,4)) {
      const src = webUrl($(el).attr('src'),url)
      if (src?.origin !== new URL(url).origin || scripts.has(src.href)) continue
      const script = await readPublic(src.href,signal,'script')
      scripts.set(src.href,script.body)
    }
    signal.throwIfAborted()
    browser ??= launch()
    const context = await (await browser).newContext({ offline: true, serviceWorkers: 'block', acceptDownloads: false })
    const close = () => context.close().catch(() => {})
    signal.addEventListener('abort',close,{once:true})
    try {
      signal.throwIfAborted()
      const page = await context.newPage()
      let served = false
      await context.route('**/*', route => {
        const req = route.request()
        if (!served && req.isNavigationRequest() && req.frame() === page.mainFrame()) {
          served = true
          return route.fulfill({ body, contentType:'text/html', headers: {
            'Content-Security-Policy': "default-src 'none'; script-src 'self' 'unsafe-inline'; form-action 'none'; base-uri 'none'; sandbox allow-scripts",
          } })
        }
        if (req.resourceType() === 'script' && scripts.has(req.url())) {
          return route.fulfill({ body:scripts.get(req.url()), contentType:'application/javascript' })
        }
        return route.abort()
      })
      await page.goto(url,{ waitUntil:'load', timeout:8000 })
      await page.waitForSelector('main h1, article, [itemtype*=JobPosting], script[type="application/ld+json"], .job-title',
        { state:'attached', timeout:2000 }).catch(() => {})
      return await page.content()
    } finally {
      signal.removeEventListener('abort',close)
      await close()
    }
  }
  return { render, close: async () => { if (browser) await browser.then(b => b.close()).catch(() => {}) } }
}
