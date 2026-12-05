// Structure check for the Phase 4.3 device-test kit. Run: node scripts/check-test-kit.cjs [--results]
//  - every item (#### D-x#) has a unique ID, a "Pass if:" line, and one checkbox line for iPhone and for Pixel,
//    each with a "Result / Notes / Screenshot?:" label;
//  - groups a to i (and the production smoke group p) each have items, and every group a-i has at least one item per device;
//  - PHASE-4-DEFECTS.md has the required columns, severity rubric, categories and a Waivers section;
//  - every `D-xN` mentioned anywhere in the kit docs refers to an item that exists.
// With --results it also prints box counts per group: [ ] not run, [x] pass, [F] fail, [-] not applicable or not run.
const fs = require('node:fs')
const path = require('node:path')
const ROOT = path.join(__dirname, '..')
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8')
const problems = []
const bad = (m) => problems.push(m)

const test = read('PHASE-4-DEVICE-TEST.md')
const parts = test.split(/^#### /m).slice(1)
const items = []
for (const part of parts) {
  const head = part.split('\n')[0]
  const m = head.match(/^(D-([a-ip])(\d+)) · (.+)$/)
  if (!m) { bad(`item heading not "D-<group><n> · title": ${head}`); continue }
  const [, id, group] = m
  const body = part.split(/\n(?=## |---\n)/)[0]
  if (items.some((i) => i.id === id)) bad(`duplicate ID ${id}`)
  if (!/\*\*Pass if:\*\* \S.{20,}/.test(body)) bad(`${id}: no "Pass if:" condition`)
  if (!/\*\*Do:\*\* \S.{10,}/.test(body)) bad(`${id}: no "Do:" steps`)
  const boxes = {}
  for (const device of ['iPhone', 'Pixel']) {
    const b = body.match(new RegExp(`^- \\[( |x|F|-)\\] ${device} — Result / Notes / Screenshot\\?:(.*)$`, 'm'))
    if (!b) bad(`${id}: missing "- [ ] ${device} — Result / Notes / Screenshot?:" line`)
    else boxes[device] = b[1]
  }
  items.push({ id, group, boxes })
}
for (const g of 'abcdefghip') if (!items.some((i) => i.group === g)) bad(`group ${g} has no items`)
for (const i of items) { const at = test.indexOf(`#### ${i.id} `); const body = test.slice(at, test.indexOf('#### ', at + 5) === -1 ? undefined : test.indexOf('#### ', at + 5)); if (/\b(TBD|TODO|etc\.?)\b/.test(body)) bad(`${i.id}: contains TBD/TODO/etc.`) }

const ids = new Set(items.map((i) => i.id))
for (const f of ['PHASE-4-DEVICE-TEST.md', 'docs/phase-4-3-owner-guide.md', 'PHASE-4-DEFECTS.md']) {
  for (const ref of read(f).match(/\bD-[a-ip]\d+\b/g) || []) if (!ids.has(ref)) bad(`${f}: refers to ${ref}, which does not exist`)
}
for (const need of ['Light', 'Dark', 'System']) if (!new RegExp(need).test(test)) bad(`appearance ${need} not covered`)
for (const need of ['(Install|Add to Home Screen)', 'airplane', 'Greek keyboard', 'persisted', 'safe area', 'Resume review']) if (!new RegExp(need, 'i').test(test)) bad(`checklist never mentions /${need}/`)

const defects = read('PHASE-4-DEFECTS.md')
const cols = ['ID', 'Item ID', 'Device', 'Group', 'Steps', 'Expected', 'Actual', 'Evidence', 'Severity', 'Category', 'Target sub-phase', 'Status']
if (!defects.includes(`| ${cols.join(' | ')} |`)) bad('PHASE-4-DEFECTS.md: triage table header is missing or differs from the required columns')
for (const w of ['Blocker', 'Major', 'Minor', 'Polish', 'PWA, Data, Layout, Accessibility, Touch, Keyboard, Design', 'fix now', '4.4', 'defer', 'Open', 'Fixed', 'Waived', 'Not reproducible', 'Works as designed', '## Waivers']) if (!defects.includes(w)) bad(`PHASE-4-DEFECTS.md: missing "${w}"`)

if (problems.length) { console.error(problems.map((p) => `FAIL  ${p}`).join('\n')); process.exit(1) }
console.log(`PASS  ${items.length} items, IDs unique, each with Do / Pass if / iPhone and Pixel lines; groups ${[...new Set(items.map((i) => i.group))].join('')}; defects file complete`)
if (process.argv.includes('--results')) {
  const label = { ' ': 'not run', x: 'pass', F: 'fail', '-': 'n/a or not run' }
  for (const g of 'abcdefghip') {
    for (const d of ['iPhone', 'Pixel']) {
      const c = { ' ': 0, x: 0, F: 0, '-': 0 }
      for (const i of items.filter((it) => it.group === g)) c[i.boxes[d]] += 1
      console.log(`group ${g} ${d.padEnd(6)}  ${Object.entries(c).map(([k, v]) => `${label[k]} ${v}`).join(', ')}`)
    }
  }
}
