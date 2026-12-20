// Dry-run of the Phase 4.3 device-test kit (no phone needed). Run: npm run e2e:kit   (needs `npm ci` only)
// Proves that scripts/build-test-deploy.sh + scripts/make-test-vocab.sh produce what docs/phase-4-3-owner-guide.md promises:
// the label shows in Settings, edited vocabulary reaches a returning user, a malformed file is really served yet the last
// valid cache is kept with a reason shown, and the 4.1 build (SOURCE_REF=aa2caba) and the last build before IndexedDB
// (SOURCE_REF=58e8573) upgrade to the current one. Both upgrades keep settings and start progress afresh: the
// vocabulary moved to per-form ids (docs/vocabulary-model.md), and S2 moved progress to IndexedDB without copying it.
// It also runs the console snippets from the owner guide (blocks tagged `js snippet:<name>`) in a real page.
const { chromium } = require('playwright')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createSiteServer, BASE: SITE_BASE } = require('./serve-site.cjs')
const { dumpDatabase, settleWrites } = require('./e2e-storage.cjs')

const ROOT = path.join(__dirname, '..')
const PORT = 4191
const BASE = `http://localhost:${PORT}${SITE_BASE}`
const FORM_COUNT = fs.readFileSync(path.join(ROOT, 'public', 'vocab', 'forms.csv'), 'utf8').trim().split('\n').length - 1
const SETTINGS_KEY = 'greek-learning-app.local-state.settings.v1'
// The keys builds before S2 kept progress, the saved review and the vocabulary copy under; an S2 build removes them.
const OLD_KEYS = ['greek-learning-app.local-state.progress.v1', 'greek-learning-app.local-state.saved-session.v1', 'greek-learning-app.vocabulary-cache.v2', 'greek-learning-app.vocabulary-cache.v1']
const PRE_S2 = '58e8573'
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

function build(label, { vocab, ref } = {}) {
  const out = path.join(tmp, label)
  const env = { ...process.env, OUT_DIR: out }
  if (ref) env.SOURCE_REF = ref
  execFileSync(path.join(ROOT, 'scripts', 'build-test-deploy.sh'), vocab ? [label, vocab] : [label], { cwd: ROOT, env, stdio: 'pipe' })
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
  await page.waitForSelector('nav, #review-title')
  await sleep(1800) // launch-time update apply (<=1.5 s) may reload once; a saved review reopens by itself (README)
  await page.waitForSelector('nav, #review-title')
  return page
}
/** Back to Study: the Study tab, or Pause when a review hides the tabs (the 4.1 build kept them in a review). */
async function toStudy(page) {
  if (await page.locator('nav').count()) await nav(page, STUDY).click()
  else await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.waitForSelector('nav')
}
// The 4.1 build calls the first tab Exercises; current builds call it Study.
const STUDY = /^(Study|Exercises)$/
const settingsText = async (page) => { await toStudy(page); await nav(page, 'Settings').click(); await page.waitForSelector('text=/Vocabulary (is|status)|Using saved|not available/'); const t = await page.locator('main').innerText(); await nav(page, STUDY).click(); return t }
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
/** [settings, progress, saved review] as text, null when missing. */
const snapshot = async (page) => {
  await settleWrites(page)
  const db = await dumpDatabase(page)
  return [await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY), db && Object.keys(db.progress).length ? JSON.stringify(db.progress) : null, db?.session.current ? JSON.stringify(db.session.current) : null]
}
/** The values of the old localStorage keys (a pre-S2 build's data). */
const oldKeys = (page) => page.evaluate((keys) => keys.map((k) => localStorage.getItem(k)), OLD_KEYS)
/** The number of progress records in IndexedDB. */
const progressCount = async (page) => { await settleWrites(page); return Object.keys((await dumpDatabase(page))?.progress ?? {}).length }

async function scenarioSequence(browser) {
  served = sites.t1
  const context = await browser.newContext({ viewport: { width: 393, height: 852 } })
  let page = await context.newPage()
  await page.goto(BASE)
  await page.evaluate(() => navigator.serviceWorker.ready)
  page = await launch(context, page)
  const s1 = await settingsText(page)
  check('t1: the label shows in Settings > App version', /Version 0\.1\.0 \(t1\), built \d{4}-/.test(s1), (s1.match(/Version [^\n]*/) || [''])[0])
  check('t1: edited chapter is absent', (await page.getByLabel('Edited Row').count()) === 0)

  // Console snippets from the guide, run against a page that has a cache, progress and a saved session.
  await page.getByRole('radio', { name: 'Choices' }).check()
  await page.getByRole('radio', { name: 'To English' }).check() // a change, so settings are written
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.locator('.choice').first().click()
  await page.locator('.feedback').waitFor()
  await settleWrites(page)
  const snap = await runSnippet(page, 'snapshot')
  check('snippet:snapshot prints settings and the four stores with sizes and hashes', typeof snap === 'string' && ['settings.v1: ', 'progress: ', 'session: ', 'vocabulary: ', 'meta: '].every((k) => snap.includes(k)) && !snap.includes('MISSING') && /progress: .*, 1 records/.test(snap) && /session: .*, 1 records/.test(snap) && new RegExp(`vocabulary: .*${FORM_COUNT} forms`).test(snap), snap.replace(/\n/g, ' | '))
  const sw = await runSnippet(page, 'sw-state')
  check('snippet:sw-state reports an active, controlling worker', /"active":"activated"/.test(sw) && /"controlled":true/.test(sw), sw)
  const persisted = await runSnippet(page, 'persisted')
  check('snippet:persisted returns a boolean and a quota estimate', /persisted: (true|false)/.test(persisted) && /usage/.test(persisted), persisted)
  await toStudy(page)
  const before = await snapshot(page)

  // t3: edited vocabulary + new build.
  served = sites.t3
  page = await launch(context, page)
  await toStudy(page) // a saved review reopens on launch
  check('t3: edited row reaches the returning user (new chapter "Edited Row" appears)', (await page.getByLabel('Edited Row').count()) === 1)
  const exp = await runSnippet(page, 'export')
  check('snippet:export prints settings, progress and the saved review as JSON', (() => { try { const j = JSON.parse(exp); return typeof j.settings === 'string' && Object.keys(j.progress).length === 1 && typeof j.session.sessionId === 'string' } catch { return false } })(), exp.slice(0, 200))
  const guardOut = await runSnippet(page, 'guard')
  check('snippet:guard prints a value (null when no apply happened)', guardOut.length > 0, guardOut)
  check('t3: settings key is unchanged by a vocabulary-only edit', (await snapshot(page))[0] === before[0])

  // t4: a malformed words.csv is really served, yet the last valid cache is kept.
  served = sites.t4
  const body = await (await fetch(`${BASE}vocab/words.csv`)).text()
  check('t4: the malformed words.csv is what is served', body === fs.readFileSync(path.join(tmp, 'malformed', 'words.csv'), 'utf8'))
  page = await launch(context, page)
  const s4 = await settingsText(page)
  check('t4: Settings says it is using saved vocabulary because the file is invalid', /Using saved vocabulary because the latest vocabulary files are invalid/.test(s4), (s4.match(/Using saved[^\n]*/) || s4.match(/Vocabulary[^\n]*/) || [''])[0])
  check('t4: last valid cache kept (chapter 99 still listed) and study still starts', (await page.getByLabel('Edited Row').count()) === 1 && await page.getByRole('button', { name: 'Start', exact: true }).isEnabled())
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  check('t4: a review prompt is on screen', (await page.locator('#review-title').count()) === 1)
  await toStudy(page)

  // t5: valid vocabulary again: status returns to current.
  served = sites.t5
  page = await launch(context, page) // the first launch only discovers the new worker; the next launch applies it
  page = await launch(context, page)
  check('t5: a saved review reopens by itself on launch (README: a refresh reopens the review)', (await page.locator('#review-title').count()) === 1)
  const s5 = await settingsText(page)
  check('t5: valid vocabulary again: Settings says "Vocabulary is current."', /Vocabulary is current\./.test(s5))
  check('t5: the second launch after the deploy shows the t5 label', /\(t5\)/.test(s5), (s5.match(/Version [^\n]*/) || [''])[0])
  await context.close()
}

/** After an upgrade from a build before S2: settings kept, old keys gone, progress and the review start afresh. */
async function checkFreshStart(page, name) {
  const settings = await page.evaluate((key) => localStorage.getItem(key), SETTINGS_KEY)
  check(`${name}: settings keep their meaning (prompt direction still Greek to English)`, settings !== null && JSON.parse(settings).value.promptDirectionPreference === 'greek-to-english', settings)
  check(`${name}: the old progress, review and vocabulary keys are removed`, (await oldKeys(page)).every((v) => v === null))
  check(`${name}: progress starts afresh and there is no review to resume`, await progressCount(page) === 0 && (await page.getByRole('button', { name: 'Resume', exact: true }).count()) === 0 && (await page.locator('#review-title').count()) === 0)
  await nav(page, 'Statistics').click()
  check(`${name}: Statistics shows no answers yet`, /No answers yet/i.test(await page.locator('main').innerText()))
  await nav(page, STUDY).click()
  check(`${name}: study still starts on the new vocabulary`, await page.getByRole('button', { name: 'Start', exact: true }).isEnabled())
}

async function scenarioUpgradeFromPreS2(browser) {
  served = sites.pre
  const context = await browser.newContext({ viewport: { width: 393, height: 852 } })
  let page = await context.newPage()
  await page.goto(BASE)
  await page.evaluate(() => navigator.serviceWorker.ready)
  page = await launch(context, page)
  await page.getByRole('radio', { name: 'To English' }).check()
  await page.getByRole('radio', { name: 'Choices' }).check()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.locator('.choice').first().click()
  await page.locator('.feedback').waitFor()
  const old = await oldKeys(page)
  check(`pre (SOURCE_REF=${PRE_S2}): progress, a saved review and the vocabulary copy are in localStorage`, old.slice(0, 3).every(Boolean))
  served = sites.t1
  let upgraded = false
  for (let i = 0; i < 4 && !upgraded; i += 1) {
    page = await launch(context, page)
    upgraded = /\(t1\)/.test(await settingsText(page))
    if (!upgraded) await sleep(2500)
  }
  check('t1: the pre-S2 install ends up on the current build', upgraded, 'after up to 4 launches')
  await checkFreshStart(page, 'upgrade from pre-S2')
  // One answer on the new build counts, and still counts after a relaunch.
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.locator('.choice').first().click()
  await page.locator('.feedback').waitFor()
  // The write is asynchronous: a page torn down in the few milliseconds before it commits loses that answer.
  await settleWrites(page)
  page = await launch(context, page)
  const kept = await progressCount(page)
  check('upgrade from pre-S2: one answer on the new build is kept across a relaunch', kept === 1, `${kept} progress records`)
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
  await page.getByRole('button', { name: 'Begin review' }).first().click()
  await page.locator('.choice').first().click()
  await page.locator('.feedback').waitFor()
  await nav(page, STUDY).click()
  check('t0: progress and a saved session exist before the upgrade', (await oldKeys(page)).slice(0, 2).every(Boolean))
  served = sites.t1
  let upgraded = false
  for (let i = 0; i < 4 && !upgraded; i += 1) { // the 4.1 build updates itself; it may need a relaunch or two
    page = await launch(context, page)
    upgraded = /App version/.test(await settingsText(page))
    if (!upgraded) await sleep(2500)
  }
  check('t1: the 4.1 install ends up on the current build', upgraded, `after up to 4 launches`)
  await checkFreshStart(page, 'upgrade from 4.1')
  await context.close()
}

;(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'greeklish-e2e-kit-'))
  let browser
  try {
    const mk = (kind) => { const d = path.join(tmp, kind); execFileSync(path.join(ROOT, 'scripts', 'make-test-vocab.sh'), [kind, d], { stdio: 'pipe' }); return d }
    const edited = mk('edited'); const malformed = mk('malformed')
    build('t0', { ref: 'aa2caba' }); build('pre', { ref: PRE_S2 }); build('t1'); build('t3', { vocab: edited }); build('t4', { vocab: malformed }); build('t5', { vocab: edited })
    await new Promise((resolve) => server.listen(PORT, '127.0.0.1', resolve))
    browser = await chromium.launch()
    for (const scenario of [scenarioSequence, scenarioUpgrade, scenarioUpgradeFromPreS2]) {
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
