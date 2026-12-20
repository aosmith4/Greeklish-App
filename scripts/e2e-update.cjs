// Emulated update-ready checks (Phase 4.2). Run: npm run e2e:update   (no build needed; it builds v1/v2/v3 itself)
// Builds three variants with `vite build --outDir <tmp>` and distinct VITE_BUILD_LABEL values (no source edits),
// serves the "currently deployed" one from a tiny static server under /Greeklish-App/ and swaps it between scenarios.
// Needs the preinstalled Playwright/Chromium (do not reinstall). Exits non-zero if any check fails.
// Screenshots go to $E2E_SHOTS (default: <os tmp>/greeklish-update-shots), never into the repo.
const { chromium } = require('playwright')
const { execFileSync } = require('node:child_process')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { dumpDatabase, settleWrites } = require('./e2e-storage.cjs')

const ROOT = path.join(__dirname, '..')
const PORT = 4180
const BASE = `http://localhost:${PORT}/Greeklish-App/`
const SHOTS = process.env.E2E_SHOTS || path.join(os.tmpdir(), 'greeklish-update-shots')
const SETTINGS_KEY = 'greek-learning-app.local-state.settings.v1'
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.csv': 'text/csv' }

let served // directory currently "deployed"
const server = http.createServer((req, res) => {
  const url = new URL(req.url, BASE)
  if (!url.pathname.startsWith('/Greeklish-App/')) { res.writeHead(404).end(); return }
  let rel = decodeURIComponent(url.pathname.slice('/Greeklish-App/'.length)) || 'index.html'
  const file = path.join(served, rel)
  if (!file.startsWith(served) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' })
  fs.createReadStream(file).pipe(res)
})

const nav = (page, name) => page.locator('nav').getByRole('button', { name, exact: true })
// The tabs are hidden during a review; Pause goes back to Study with the review saved.
const pause = (page) => page.getByRole('button', { name: 'Pause', exact: true }).click()
const registrationState = (page) => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { waiting: Boolean(r && r.waiting), installing: Boolean(r && r.installing), active: Boolean(r && r.active) } })
const triggerUpdate = (page) => page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update() })
const triggerVisibility = (page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
async function waitFor(fn, timeout = 15000) {
  const end = Date.now() + timeout
  while (Date.now() < end) { try { if (await fn()) return true } catch { /* page navigating */ } await sleep(100) }
  return false
}
async function marker(page) {
  await nav(page, 'Settings').click()
  const text = await page.locator('.build-marker').innerText()
  await nav(page, 'Study').click()
  return text
}
async function install(browser, label, viewport = { width: 393, height: 852 }) {
  served = builds[label]
  const context = await browser.newContext({ viewport })
  const page = await context.newPage()
  await page.goto(BASE)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForSelector('.start-action')
  const controlled = await page.evaluate(() => Boolean(navigator.serviceWorker.controller))
  return { context, page, controlled }
}
const counter = (page) => { const c = { navs: 0 }; page.on('framenavigated', (f) => { if (f === page.mainFrame()) c.navs += 1 }); return c }
// Settings (localStorage), progress and the saved review (IndexedDB) as text, and the cached vocabulary sources.
const snapshot = async (page) => {
  await settleWrites(page)
  const db = await dumpDatabase(page)
  const settings = await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY)
  return {
    keys: [settings, db && Object.keys(db.progress).length ? JSON.stringify(db.progress) : null, db?.session.current ? JSON.stringify(db.session.current) : null],
    vocab: JSON.stringify(db?.vocabulary.current?.sources),
  }
}

const builds = {}
let tmp

async function scenarioTapAndData(browser) {
  const { context, page, controlled } = await install(browser, 'v1')
  check('(1) v1 loaded and controlled by its service worker', controlled && /\(v1\)/.test(await marker(page)))
  const nc = counter(page)
  // Progress + saved session on v1.
  await page.getByRole('radio', { name: 'To English' }).check()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const promptText = await page.locator('#review-title').innerText()
  await page.locator('.choice').first().click()
  await page.locator('.feedback').waitFor()
  await pause(page)
  const before = await snapshot(page)
  await page.evaluate(() => { window.__tab = 'same-tab' })
  served = builds.v2
  await triggerUpdate(page)
  const shown = await waitFor(() => page.locator('.update-banner').count().then((n) => n === 1))
  check('(1) v2 deployed: registration.update() shows the banner on the v1 page without a manual reload', shown && (await page.evaluate(() => window.__tab)) === 'same-tab' && nc.navs === 0)
  const banner = page.locator('.update-banner')
  check('(1) banner has role=status, aria-live=polite, no review note outside review', (await banner.getAttribute('role')) === 'status' && (await banner.getAttribute('aria-live')) === 'polite' && !/unsent typed answer/.test(await banner.innerText()))

  await page.getByRole('button', { name: 'Update now' }).click()
  // The app comes back where it was: on Study, or (as it does after a reload) in the review it resumed.
  await waitFor(() => page.locator('nav, #review-title').count().then((n) => n >= 1).catch(() => false) && nc.navs >= 1)
  await sleep(2500)
  check('(2) tap Update: the page reloaded exactly once and never again', nc.navs === 1, `navigations=${nc.navs}`)
  const after = await snapshot(page)
  check('(3) settings, progress and saved session are byte-identical after the update; vocabulary sources unchanged', JSON.stringify(after.keys) === JSON.stringify(before.keys) && after.vocab === before.vocab && before.keys.every(Boolean))
  let resumed = ''
  if (await page.locator('#review-title').count()) {
    resumed = await page.locator('#review-title').innerText()
    await pause(page)
  }
  const m = await marker(page)
  check('(2) Settings shows the v2 marker, no banner left', /\(v2\)/.test(m) && (await page.locator('.update-banner').count()) === 0, m)
  if (!resumed) {
    await page.getByRole('button', { name: 'Resume', exact: true }).click()
    resumed = await page.locator('#review-title').innerText()
  }
  check('(3) Resume still works and shows the same prompt', resumed === promptText, `${promptText} -> ${resumed}`)
  await context.close()
}

async function scenarioLaunchApply(browser) {
  // An idle v1 tab stays open (a backgrounded app): that keeps the v3 worker waiting instead of the browser
  // activating it by itself once every client is gone. A fresh launch in a second tab must then apply it.
  const { context, page: idle } = await install(browser, 'v1')
  const idleNav = counter(idle)
  await idle.evaluate(() => { window.__tab = 'idle-tab' })
  served = builds.v3
  await triggerUpdate(idle)
  const waiting = await waitFor(async () => (await registrationState(idle)).waiting)
  const fresh = await context.newPage()
  const nc = counter(fresh)
  await fresh.goto(BASE)
  await fresh.waitForSelector('nav', { timeout: 15000 })
  await sleep(2500)
  const m = await marker(fresh)
  const guard = await fresh.evaluate(() => sessionStorage.getItem('greeklish.pwa-update.apply-guard'))
  check('(4) fresh launch applied the waiting v3 with no tap: ends on v3, no banner', waiting && /\(v3\)/.test(m) && (await fresh.locator('.update-banner').count()) === 0, m)
  check('(4) exactly one apply-reload (initial load + 1 reload), no reload loop, guard key set', nc.navs === 2 && Boolean(guard), `navigations=${nc.navs}`)
  check('(4) the other, idle tab was not reloaded by the launch apply', idleNav.navs === 0 && (await idle.evaluate(() => window.__tab)) === 'idle-tab')
  await context.close()
}

async function scenarioReviewOpen(browser) {
  const { context, page } = await install(browser, 'v1')
  const nc = counter(page)
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  const title = await page.locator('#review-title').innerText()
  await page.evaluate(() => { window.__tab = 'review-tab' })
  served = builds.v3
  await triggerVisibility(page) // visibility path
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r.update())) // make sure within the test window
  const shown = await waitFor(() => page.locator('.update-banner').count().then((n) => n === 1))
  await sleep(3000)
  const note = shown ? await page.locator('.update-banner').innerText() : ''
  const state = await registrationState(page)
  check('(5) with a review open, a waiting v3 does not reload the page by itself', shown && nc.navs === 0 && (await page.evaluate(() => window.__tab)) === 'review-tab' && (await page.locator('#review-title').innerText()) === title)
  check('(5) the worker is still waiting (never auto-activated) and the banner shows the in-review note', state.waiting && /Updating reloads the app; an unsent typed answer is not kept\./.test(note))
  await context.close()
}

async function scenarioRepeated(browser) {
  const { context, page } = await install(browser, 'v1')
  const nc = counter(page)
  await page.evaluate(() => {
    window.__seen = { max: 0, removals: 0, updatefound: 0 }
    const root = document.getElementById('root')
    new MutationObserver((records) => {
      window.__seen.max = Math.max(window.__seen.max, document.querySelectorAll('.update-banner').length)
      for (const r of records) r.removedNodes.forEach((n) => { if (n.nodeType === 1 && (n.matches('.update-banner') || n.querySelector('.update-banner'))) window.__seen.removals += 1 })
    }).observe(root, { childList: true, subtree: true })
    navigator.serviceWorker.getRegistration().then((r) => r.addEventListener('updatefound', () => { window.__seen.updatefound += 1 }))
  })
  served = builds.v2
  await triggerUpdate(page)
  await waitFor(() => page.locator('.update-banner').count().then((n) => n === 1))
  await waitFor(async () => (await registrationState(page)).waiting)
  served = builds.v3
  await triggerUpdate(page)
  await waitFor(() => page.evaluate(() => window.__seen.updatefound >= 2))
  await waitFor(async () => { const s = await registrationState(page); return s.waiting && !s.installing })
  await sleep(1000)
  const seen = await page.evaluate(() => window.__seen)
  check('(6) v2 waiting then v3 deployed: still exactly one banner, never stacked or flashing', (await page.locator('.update-banner').count()) === 1 && seen.max === 1 && seen.removals === 0 && seen.updatefound >= 2, JSON.stringify(seen))
  await page.getByRole('button', { name: 'Update now' }).click()
  await waitFor(() => nc.navs >= 1)
  await sleep(2000)
  const m = await marker(page)
  check('(6) Update lands on v3 after one reload', /\(v3\)/.test(m) && nc.navs === 1, `${m}; navigations=${nc.navs}`)
  await context.close()
}

async function scenarioOffline(browser) {
  const { context, page } = await install(browser, 'v1')
  const nc = counter(page)
  served = builds.v2
  await triggerUpdate(page)
  await waitFor(() => page.locator('.update-banner').count().then((n) => n === 1))
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Update now' }).click()
  await waitFor(() => nc.navs >= 1)
  await sleep(2000)
  const ok = await waitFor(() => page.locator('nav').count().then((n) => n === 1))
  const m = ok ? await marker(page) : ''
  check('(7) Update tapped while offline works: reloads once offline onto v2', ok && /\(v2\)/.test(m) && nc.navs === 1, `${m}; navigations=${nc.navs}`)
  await context.close()
}

async function scenarioMultiTab(browser) {
  const { context, page: a } = await install(browser, 'v1')
  const b = await context.newPage()
  await b.goto(BASE)
  await b.waitForSelector('.start-action')
  const na = counter(a), nb = counter(b)
  await b.evaluate(() => { window.__tab = 'tab-b' })
  served = builds.v2
  await triggerUpdate(a)
  await waitFor(() => b.locator('.update-banner').count().then((n) => n === 1))
  const both = (await a.locator('.update-banner').count()) === 1 && (await b.locator('.update-banner').count()) === 1
  await a.getByRole('button', { name: 'Update now' }).click()
  await waitFor(() => na.navs >= 1)
  await sleep(3000)
  check('(multi-tab) tapping Update in tab A reloads A once and never reloads tab B', both && na.navs === 1 && nb.navs === 0 && (await b.evaluate(() => window.__tab)) === 'tab-b', `A navigations=${na.navs}, B navigations=${nb.navs}`)
  await context.close()
}

const overlap = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
async function scenarioLayout(browser) {
  fs.mkdirSync(SHOTS, { recursive: true })
  const { context, page } = await install(browser, 'v1')
  served = builds.v2
  await triggerUpdate(page)
  await waitFor(() => page.locator('.update-banner').count().then((n) => n === 1))
  const sizes = [[360, 740], [393, 852], [412, 915]]
  const themes = [['light', 'light'], ['dark', 'dark'], ['system', 'light'], ['system', 'dark']] // [appearance setting, emulated OS scheme]
  let failures = 0, combos = 0
  const assertLayout = async (tag) => {
    const info = await page.evaluate(() => {
      const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height } }
      const banner = document.querySelector('.update-banner')
      const button = banner && banner.querySelector('button')
      const others = Array.from(document.querySelectorAll('main button, main input, main select, main label.radio-option, main label.check-option, main .choice')).map(rect)
      return {
        banner: banner && rect(banner), button: button && rect(button), others,
        position: banner && getComputedStyle(banner).position, overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        headerBottom: rect(document.querySelector('header')).y + rect(document.querySelector('header')).height,
        note: banner ? /unsent typed answer/.test(banner.textContent) : false,
      }
    })
    combos += 1
    const bad = !info.banner || info.others.some((o) => overlap(info.banner, o)) || info.button.width < 44 || info.button.height < 44 || info.position !== 'static' || info.overflowX || info.banner.y < info.headerBottom - 1
    if (bad) { failures += 1; console.log(`      layout problem at ${tag}: ${JSON.stringify({ banner: info.banner, button: info.button, position: info.position, overflowX: info.overflowX })}`) }
    return info
  }
  const shot = (tag) => page.screenshot({ path: path.join(SHOTS, `${tag}.png`) })
  let noteOnlyInReview = true
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h })
    for (const [appearance, scheme] of themes) {
      await page.emulateMedia({ colorScheme: scheme })
      await nav(page, 'Settings').click()
      await page.getByLabel(appearance[0].toUpperCase() + appearance.slice(1), { exact: true }).check()
      await nav(page, 'Study').click()
      const tagBase = `${w}x${h}-${appearance}${appearance === 'system' ? '-os-' + scheme : ''}`
      const ex = await assertLayout(`${tagBase} exercises`); noteOnlyInReview = noteOnlyInReview && !ex.note
      await shot(`${tagBase}-exercises`)
      // multiple-choice review
      await page.getByRole('radio', { name: 'Choices' }).check()
      await page.getByRole('button', { name: 'Start', exact: true }).click()
      const mc = await assertLayout(`${tagBase} review-mc`); noteOnlyInReview = noteOnlyInReview && mc.note
      await shot(`${tagBase}-review-mc`)
      await page.locator('.choice').first().click()
      await page.locator('.feedback').waitFor()
      await assertLayout(`${tagBase} review-mc-feedback`)
      await pause(page)
      // typed review
      await page.getByRole('radio', { name: 'Exact typing' }).check()
      await page.getByRole('button', { name: 'Start', exact: true }).click()
      const ty = await assertLayout(`${tagBase} review-typed`); noteOnlyInReview = noteOnlyInReview && ty.note
      await shot(`${tagBase}-review-typed`)
      await page.locator('#typed-answer').fill('x')
      await page.getByRole('button', { name: 'Submit answer' }).click()
      await page.locator('.feedback').waitFor()
      await assertLayout(`${tagBase} review-typed-feedback`)
      await pause(page)
    }
  }
  check('banner layout at 360x740, 393x852, 412x915 x light/dark/system(light,dark) x Study/Review(mc,typed,feedback): in flow under the header, no overlap with Submit/Next/inputs/choices, Update button >= 44x44, no horizontal overflow', failures === 0, `${combos} states checked, ${failures} problems; screenshots in ${SHOTS}`)
  check('the in-review note appears only while a review is on screen', noteOnlyInReview)
  await context.close()
}

;(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'greeklish-e2e-update-'))
  let browser
  try {
    for (const label of ['v1', 'v2', 'v3']) {
      builds[label] = path.join(tmp, label)
      execFileSync('npx', ['vite', 'build', '--outDir', builds[label], '--emptyOutDir'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, VITE_BUILD_LABEL: label } })
    }
    served = builds.v1
    await new Promise((resolve) => server.listen(PORT, resolve))
    browser = await chromium.launch()
    for (const scenario of [scenarioTapAndData, scenarioLaunchApply, scenarioReviewOpen, scenarioRepeated, scenarioOffline, scenarioMultiTab, scenarioLayout]) {
      try { await scenario(browser) } catch (error) { check(`${scenario.name} ran to completion`, false, String(error)) }
    }
  } catch (error) {
    check('script ran to completion', false, String(error))
  } finally {
    if (browser) await browser.close()
    server.close()
    fs.rmSync(tmp, { recursive: true, force: true })
  }
  process.exit(results.length && results.every(Boolean) ? 0 : 1)
})()
