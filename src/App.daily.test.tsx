import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { seedProgress, settle, stored } from './test/database'
import { toggleChapter } from './test/ui'
import type { FormProgress, SavedSession, StorageLike } from './localState'
import { localDay } from './schedule'
import { vocabFetcher } from './test/vocabFixture'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

// Twelve expressions, each one form whose ID is the word's: w1 … w12. w1–w11 are in chapter 1, w12 in chapter 2.
const greek = ['γεια', 'ευχαριστώ', 'ναι', 'όχι', 'καλά', 'μπράβο', 'αντίο', 'εντάξει', 'παρακαλώ', 'συγγνώμη', 'καλημέρα', 'καληνύχτα']
const rows = greek.map((word, index) => `w${index + 1},${word},expression,Indeclinable,Base,,${word},,w${index + 1},${index === 11 ? 2 : 1}`)
// The clock, local time: 10 in the morning of 20 December 2026, unless a test moves it.
let clock = new Date(2026, 11, 20, 10, 0)
const today = () => localDay(clock)
let sequence = 0
const makeRandom = () => { let n = 0; return () => { n += 1; return (n * 0.6180339887) % 1 } }

async function mount(storage: StorageLike): Promise<{ root: Root; container: HTMLElement }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(<App storage={storage} loadOptions={{ fetcher: vocabFetcher(rows) }} random={makeRandom()} now={() => clock} createSessionId={() => `daily-${++sequence}`} />)
  })
  await settle()
  return { root, container }
}
const unmount = async ({ root }: { root: Root }) => { await act(async () => { root.unmount() }) }
const click = async (container: HTMLElement, text: string) => {
  const found = Array.from(container.querySelectorAll('button')).find(item => item.textContent === text || item.getAttribute('aria-label') === text)
  if (!found) throw new Error(`no button ${text}`)
  await act(async () => { found.click() })
  await settle()
}
const daily = (container: HTMLElement) => container.querySelector('[aria-labelledby="daily-title"]')
/** A form answered once in Meaning, due on `due` with this run. */
const scheduled = (due: number, run = 1): FormProgress => ({ c: { le: [1, run ? 1 : 0] }, s: { r: [run, due] } })

/** The vocabulary is saved first, so the forms exist; then the schedules an earlier visit would have left. */
async function seeded(forms: Record<string, FormProgress>) {
  const storage = new MemoryStorage()
  await unmount(await mount(storage))
  await seedProgress(forms)
  return storage
}
const session = async () => (await stored()).session as SavedSession

afterEach(() => {
  document.body.replaceChildren()
  clock = new Date(2026, 11, 20, 10, 0)
})

test('Daily Study is hidden until some form has a schedule', async () => {
  const { container } = await mount(new MemoryStorage())
  expect(daily(container)).toBeNull()
})

test('it counts the forms due in each activity from every chapter, and a tap reviews them graded against every chapter', async () => {
  const forms = {
    w1: scheduled(today() - 2),
    w2: scheduled(today()),
    w3: scheduled(today() + 1),
    w12: scheduled(today() - 5),
    w4: { c: { amg: [1, 0] }, s: { a: [0, today()] } } as FormProgress,
  }
  const { container } = await mount(await seeded(forms))
  // Study is on chapter 2; Daily Study covers every chapter anyway.
  await toggleChapter(container, '2')
  expect(Array.from(daily(container)!.querySelectorAll('.daily-activity')).map(button => button.textContent)).toEqual(['Meaning3', 'Articles & pronouns1'])

  await click(container, 'Meaning, 3 due')
  expect(container.querySelector('.review-card')).not.toBeNull()
  const saved = await session()
  expect([...saved.queueEntryIds!].sort()).toEqual(['w1', 'w12', 'w2'])
  expect(saved.limit).toBe(3)
  // Every chapter's forms decide wrong choices and accepted answers.
  expect(saved.eligibleEntryIds).toHaveLength(12)
  expect(saved.selection).toMatchObject({ activity: 'recall', selectedChapters: [] })
  // Study's own choices are kept.
  await click(container, 'Pause')
  expect(container.querySelector('.start-summary')?.textContent).toContain('Meaning in chapter 2')
})

test('a review takes the most overdue, up to the session length; the rest stay due', async () => {
  // w1 is the most overdue, w11 the least.
  const forms = Object.fromEntries(Array.from({ length: 11 }, (_, index) => [`w${index + 1}`, scheduled(today() - 11 + index)]))
  const { container } = await mount(await seeded(forms))
  await act(async () => { (container.querySelector('input[name="length"][value="10"]') as HTMLInputElement).click() })
  expect(daily(container)!.textContent).toContain('A tap reviews an activity’s 10 most overdue; the rest stay due.')
  await click(container, 'Meaning, 11 due')
  const saved = await session()
  expect([...saved.queueEntryIds!].sort()).toEqual(['w1', 'w10', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7', 'w8', 'w9'])
  expect(saved.limit).toBe(10)
})

test('with nothing due it says when the next forms are, and the day turns over at local midnight', async () => {
  clock = new Date(2026, 11, 20, 23, 59)
  const forms = { w1: scheduled(today() + 1), w2: scheduled(today() + 1), w3: scheduled(today() + 4) }
  const { container } = await mount(await seeded(forms))
  expect(daily(container)!.textContent).toContain('Nothing due today. 2 due tomorrow.')
  expect(daily(container)!.querySelector('.daily-activity')).toBeNull()

  clock = new Date(2026, 11, 21, 0, 1)
  await click(container, 'Statistics')
  await click(container, 'Study')
  expect(Array.from(daily(container)!.querySelectorAll('.daily-activity')).map(button => button.textContent)).toEqual(['Meaning2'])
})

test('a set-aside form is not due until it is put back', async () => {
  // Six misses and none right: a problem word, so Statistics can set it aside.
  const forms = { w1: { c: { le: [6, 0] }, s: { r: [0, today()] } } as FormProgress, w2: scheduled(today()) }
  const { container } = await mount(await seeded(forms))
  expect(daily(container)!.textContent).toContain('Meaning2')
  await click(container, 'Statistics')
  await click(container, 'Set aside: γεια, Meaning')
  await click(container, 'Study')
  expect(daily(container)!.textContent).toContain('Meaning1')
  await click(container, 'Meaning, 1 due')
  expect((await session()).queueEntryIds).toEqual(['w2'])
})
