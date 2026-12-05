// Dry-run of the Phase 4.3 device-test kit (no phone needed). Run: npm run e2e:kit   (needs `npm ci` only)
// Proves that scripts/build-test-deploy.sh + scripts/make-test-csv.sh produce what docs/phase-4-3-owner-guide.md promises:
// the label shows in Settings, an edited CSV reaches a returning user, a malformed CSV is really served yet the last valid
// cache is kept with a reason shown, and the 4.1 build (SOURCE_REF=aa2caba) upgrades to the current one without data loss.
// It also runs the console snippets from the owner guide (blocks tagged `js snippet:<name>`) in a real page.
const { chromium } = require('playwright')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createSiteServer, BASE: SITE_BASE } = require('./serve-site.cjs')

const ROOT = path.join(__dirname, '..')
const PORT = 4191
const BASE = `http://localhost:${PORT}${SITE_BASE}`
const KEYS = ['greek-learning-app.local-state.settings.v1', 'greek-learning-app.local-state.progress.v1', 'greek-learning-app.local-state.saved-session.v1']
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const nav = (page, name) => page.locator('nav').getByRole('button', { name, exact: true })

const guide = fs.readFileSync(path.join(ROOT, 'docs', 'phase-4-3-owner-guide.md'), 'utf8')
const snippet = (name) => {
  const m = guide.match(new RegExp('```js snippet:' + name + '\\n([\\s\\S]*?)```'))
  if (!m) throw new Error(`snippet ${name} not found in the owner guide`)
  return m[1]
}

let tmp, served
const sites = {}
const server = createSiteServer(() => served)

function build(label, { csv, ref } = {}) {
  const out = path.join(tmp, label)
  const env = { ...process.env, OUT_DIR: out }
  if (ref) env.SOURCE_REF = ref
  execFileSync(path.join(ROOT, 'scripts', 'build-test-deploy.sh'), csv ? [label, csv] : [label], { cwd: ROOT, env, stdio: 'pipe' })
  sites[label] = out
}
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout
  while (Date.now() < end) { try { if (await fn()) return true } catch { /* navigating */ } await sleep(150) }
  return false
}
/** A relaunch: close the page, open a new one in the same context (same storage, service worker kept). */
async function launch(context, old) {
  if (old) await old.close()
  const page = await context.newPage()
  await page.goto(BASE)
  await page.waitForSelector('nav')
  await sleep(1800) // launch-time update apply (<=1.5 s) may reload once; a saved review reopens by itself (README)
  await page.waitForSelector('nav')
  return page
}
const settingsText = async (page) => { await nav(page, 'Settings').click(); await page.waitForSelector('text=/Vocabulary (is|status)|Using saved|not available/'); const t = await page.locator('main').innerText(); await nav(page, 'Exercises').click(); return t }
/** Runs a guide snippet and returns what it printed with console.log. */
async function runSnippet(page, name) {
  const lines = []
  const onConsole = (m) => lines.push(m.text())
  page.on('console', onConsole)
  await page.evaluate((src) => { (0, eval)(src) }, snippet(name))
  await sleep(400)
  page.off('console', onConsole)
  return lines.join('\n')
}
const snapshot = (page) => page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), KEYS)

async function scenarioSequence(browser) {
  served = sites.t1
  const context = await browser.newContext({ viewport: { width: 393, height: 852 } })
  let page = await context.newPage()
  await page.goto(BASE)
  await page.evaluate(() => navigator.serviceWorker.ready)
  page = await launch(context, page)
  const s1 = await settingsText(page)
  check('t1: the label shows in Settings > App version', /Version 0\.1\.0 \(t1\), built \d{4}-/.test(s1), (s1.match(/Version [^\n]*/) || [''])[0])
  check('t1: edited chapter is absent', (await page.getByLabel('99 - Edited Row').count()) === 0)

  // Console snippets from the guide, run against a page that has a cache, progress and a saved session.
  await page.locator('select[aria-label="Challenge level"]').selectOption('multiple-choice')
  await page.getByRole('button', { name: 'Begin review' }).click()
  await page.locator('.choice').first().click()
  await page.locator('.feedback').waitFor()
  const snap = await runSnippet(page, 'snapshot')
  check('snippet:snapshot prints the four keys with sizes and hashes', typeof snap === 'string' && ['settings.v1', 'progress.v1', 'saved-session.v1', 'vocabulary-cache.v1'].every((k) => snap.includes(k)) && !snap.includes('MISSING') && /progress\.v1: .*1 items/.test(snap) && /vocabulary-cache\.v1: .*425 items/.test(snap), snap.replace(/\n/g, ' | '))
  const sw = await runSnippet(page, 'sw-state')
  check('snippet:sw-state reports an active, controlling worker', /"active":"activated"/.test(sw) && /"controlled":true/.test(sw), sw)
  const persisted = await runSnippet(page, 'persisted')
  check('snippet:persisted returns a boolean and a quota estimate', /persisted: (true|false)/.test(persisted) && /usage/.test(persisted), persisted)
  await page.getByRole('button', { name: '← Exercises' }).click()
  const before = await snapshot(page)

  // t3: edited CSV + new build.
  served = sites.t3
  page = await launch(context, page)
  check('t3: edited row reaches the returning user (new chapter "99 - Edited Row" appears)', (await page.getByLabel('99 - Edited Row').count()) === 1)
  const exp = await runSnippet(page, 'export')
  check('snippet:export prints the three user-data keys as JSON', (() => { try { const j = JSON.parse(exp); return ['settings', 'progress', 'session'].every((k) => typeof j[k] === 'string') } catch { return false } })())
  const guardOut = await runSnippet(page, 'guard')
  check('snippet:guard prints a value (null when no apply happened)', guardOut.length > 0, guardOut)
  check('t3: settings key is unchanged by a CSV-only edit', (await snapshot(page))[0] === before[0])

  // t4: malformed CSV is really served, yet the last valid cache is kept.
  served = sites.t4
  const body = await (await fetch(`${BASE}Greek%20Vocab.csv`)).text()
  check('t4: the malformed CSV is what is served', body === fs.readFileSync(path.join(tmp, 'malformed.csv'), 'utf8'))
  page = await launch(context, page)
  const s4 = await settingsText(page)
  check('t4: Settings says it is using saved vocabulary because the file is invalid', /Using saved vocabulary because the latest vocabulary file is invalid/.test(s4), (s4.match(/Using saved[^\n]*/) || s4.match(/Vocabulary[^\n]*/) || [''])[0])
  check('t4: last valid cache kept (chapter 99 still listed) and study still starts', (await page.getByLabel('99 - Edited Row').count()) === 1 && await page.getByRole('button', { name: 'Begin review' }).isEnabled())
  await page.getByRole('button', { name: 'Begin review' }).click()
  check('t4: a review prompt is on screen', (await page.locator('#review-title').count()) === 1)
  await page.getByRole('button', { name: '← Exercises' }).click()

  // t5: valid CSV again: status returns to current.
  served = sites.t5
  page = await launch(context, page) // the first launch only discovers the new worker; the next launch applies it
  page = await launch(context, page)
  check('t5: a saved review reopens by itself on launch (README: a refresh reopens the review)', (await page.locator('#review-title').count()) === 1)
  const s5 = await settingsText(page)
  check('t5: valid CSV again: Settings says "Vocabulary is current."', /Vocabulary is current\./.test(s5))
  check('t5: the second launch after the deploy shows the t5 label', /\(t5\)/.test(s5), (s5.match(/Version [^\n]*/) || [''])[0])
  await context.close()
}

async function scenarioUpgrade(browser) {
  served = sites.t0
  const context = await browser.newContext({ viewport: { width: 393, height: 852 } })
  let page = await context.newPage()
  await page.goto(BASE)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await page.waitForSelector('text=Begin review')
  await page.locator('select[aria-label="Prompt direction"]').selectOption('greek-to-english')
  check('t0 (SOURCE_REF=aa2caba): the 4.1 build has no App version section', !/App version/.test(await settingsText(page)))
  await page.getByRole('button', { name: 'Begin review' }).click()
  await page.locator('.choice').first().click()
  await page.locator('.feedback').waitFor()
  const prompt = await page.locator('#review-title').innerText()
  await page.getByRole('button', { name: '← Exercises' }).click()
  const before = await snapshot(page)
  check('t0: progress and a saved session exist before the upgrade', before.every(Boolean))
  served = sites.t1
  let upgraded = false
  for (let i = 0; i < 4 && !upgraded; i += 1) { // the 4.1 build updates itself; it may need a relaunch or two
    page = await launch(context, page)
    upgraded = /App version/.test(await settingsText(page))
    if (!upgraded) await sleep(2500)
  }
  check('t1: the 4.1 install ends up on the current build', upgraded, `after up to 4 launches`)
  const after = await snapshot(page)
  check('upgrade: settings, progress and saved session are byte-identical', JSON.stringify(before) === JSON.stringify(after))
  await nav(page, 'Exercises').click()
  await page.getByRole('button', { name: 'Resume review' }).click()
  check('upgrade: Resume review shows the same prompt', (await page.locator('#review-title').innerText()) === prompt)
  await context.close()
}

;(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'greeklish-e2e-kit-'))
  let browser
  try {
    const mk = (kind) => { const f = path.join(tmp, `${kind}.csv`); execFileSync(path.join(ROOT, 'scripts', 'make-test-csv.sh'), [kind, f], { stdio: 'pipe' }); return f }
    const edited = mk('edited'); const malformed = mk('malformed')
    build('t0', { ref: 'aa2caba' }); build('t1'); build('t3', { csv: edited }); build('t4', { csv: malformed }); build('t5', { csv: edited })
    await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve))
    browser = await chromium.launch()
    for (const scenario of [scenarioSequence, scenarioUpgrade]) {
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
