// Emulated PWA checks against `vite preview` (build first: npm run build). Rerun: node scripts/e2e-offline.cjs
// Needs the preinstalled Playwright/Chromium (do not reinstall). Exits non-zero if any check fails.
const { chromium } = require('playwright')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { dumpDatabase, deleteDatabase, settleWrites } = require('./e2e-storage.cjs')

const PORT = 4173
const BASE = `http://localhost:${PORT}/Greeklish-App/`
const CSV_FILE = path.join(__dirname, '..', 'dist', 'vocab', 'forms.csv')
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`) }
// The cached vocabulary record in IndexedDB, once the launch's write has landed.
const cachedVocabulary = async (page) => { await settleWrites(page); return (await dumpDatabase(page))?.vocabulary.current }
// Number of forms in the cached forms.csv (data lines after the header).
const cacheLength = async (page) => {
  const record = await cachedVocabulary(page)
  return record?.sources ? record.sources['forms.csv'].trim().split('\n').length - 1 : 0
}

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try { if ((await fetch(BASE)).ok) return } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error('preview server did not start')
}

async function startReview(page) {
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const typed = page.locator('form input')
  if (await typed.count()) {
    await typed.first().fill('test')
    await page.getByRole('button', { name: 'Submit answer' }).click()
  } else {
    await page.locator('.choice').first().click()
  }
  return page.locator('[role="status"], .feedback').first().waitFor({ timeout: 5000 }).then(() => true, () => false)
}

;(async () => {
  const original = fs.readFileSync(CSV_FILE, 'utf8')
  const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { cwd: path.join(__dirname, '..'), stdio: 'ignore' })
  const browser = await chromium.launch()
  try {
    await waitForServer()
    const context = await browser.newContext({ viewport: { width: 393, height: 852 } })
    const page = await context.newPage()

    // (a) service worker registers and controls the page
    await page.goto(BASE)
    await page.evaluate(() => navigator.serviceWorker.ready)
    await page.reload()
    await page.waitForSelector('.start-action')
    check('(a) service worker controls the page', await page.evaluate(() => Boolean(navigator.serviceWorker.controller)))
    const online = await cacheLength(page)
    check('vocabulary cached after online load', online > 0, `${online} entries`)

    // (b) offline reload: shell + vocabulary + study
    await context.setOffline(true)
    await page.reload()
    await page.waitForSelector('.start-action')
    check('(b) offline reload shows shell', await page.locator('nav').count() === 1)
    check('(b) offline reload shows vocabulary (from cache)', /\d+ prompts/.test(await page.locator('main').innerText()) && !/unavailable/i.test(await page.locator('main').innerText()) && await cacheLength(page) === online)
    check('(b) review starts and an answer submits offline', await startReview(page))

    // (c) deep path offline returns the shell
    const deep = await context.newPage()
    const response = await deep.goto(`${BASE}some/deep/path`)
    check('(c) deep path offline serves the shell', Boolean(response) && await deep.locator('nav').count() === 1, `status ${response && response.status()}`)
    await deep.close()

    // Precached vocabulary is the fallback when offline and nothing is saved.
    await deleteDatabase(page)
    await page.evaluate(() => localStorage.clear())
    await page.goto(BASE)
    await page.waitForSelector('.start-action')
    check('offline with empty storage falls back to the precached vocabulary', await cacheLength(page) === online)
    await context.setOffline(false)

    // A deployed vocabulary edit reaches an online user on next launch (no service worker update).
    // Adds an alternative spelling to the first form: the files stay valid and the form count is unchanged.
    const lines = original.split('\n')
    const cells = lines[1].split(',')
    cells[2] = 'άνδρας'
    fs.writeFileSync(CSV_FILE, [lines[0], cells.join(','), ...lines.slice(2)].join('\n'))
    await page.reload()
    await page.waitForSelector('.start-action')
    const edited = (await cachedVocabulary(page)).sources['forms.csv']
    check('online launch picks up an edited forms.csv without a service worker update', edited.split('\n')[1].split(',')[2] === 'άνδρας' && await cacheLength(page) === online)
    fs.writeFileSync(CSV_FILE, original)

    // (d) installability via CDP
    const cdp = await context.newCDPSession(page)
    await cdp.send('Page.enable')
    const { installabilityErrors: errors } = await cdp.send('Page.getInstallabilityErrors')
    const { errors: manifestErrors } = await cdp.send('Page.getAppManifest')
    check('(d) no installability errors', errors.length === 0, JSON.stringify(errors))
    check('(d) no manifest errors', manifestErrors.length === 0, JSON.stringify(manifestErrors))
  } catch (error) {
    check('script ran to completion', false, String(error))
  } finally {
    fs.writeFileSync(CSV_FILE, original)
    await browser.close()
    server.kill()
  }
  process.exit(results.every(Boolean) ? 0 : 1)
})()
