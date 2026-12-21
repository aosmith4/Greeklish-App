import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { seedProgress, settle, stored, storedVocabulary, testDatabase } from './test/database'
import { chooseOption, openStatGroup } from './test/ui'
import { LOCAL_STATE_KEYS, answeredCount, defaultLearnerSettings, loadSettings, saveSettings, type AttemptRecord, type SavedSession, type StorageLike } from './localState'
import { progressFrom } from './test/progress'
import { vocabFetcher } from './test/vocabFixture'
import { readVocabularyCache } from './vocabulary'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const rows = [
  'hello,γεια,expression,Indeclinable,Base,,γεια,,hello,One',
  'run,τρέχω,verb,Indeclinable,Base,,τρέχω,,run,Two',
  'book,βιβλίο,noun,Common,Base,,βιβλίο,,book,Three',
]
const fetcher = vocabFetcher(rows)
const failingFetcher = async () => { throw new Error('offline') }
let sequence = 0
const makeRandom = () => { let n = 0; return () => { n += 1; return (n * 0.6180339887) % 1 } }
const base = { now: () => new Date('2026-02-03T04:05:06.000Z'), createSessionId: () => `stat-session-${++sequence}` }

async function mount(storage: StorageLike, fetch: (url: string) => Promise<Response> = fetcher): Promise<{ root: Root; container: HTMLElement }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} loadOptions={{ fetcher: fetch }} random={makeRandom()} {...base} />) })
  await settle()
  return { root, container }
}
const button = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent === text) as HTMLButtonElement | undefined
const click = async (container: HTMLElement, text: string) => { const b = button(container, text); if (!b) throw new Error(`no button ${text}`); await act(async () => { b.click() }) }
const escape = async () => { await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) }) }
const choose = chooseOption
const type = async (container: HTMLElement, text: string) => {
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const submit = async (container: HTMLElement) => { await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }) }
const startStrict = async (container: HTMLElement) => {
  await choose(container, 'Answer by', 'strict-answer')
  await choose(container, 'Direction', 'english-to-greek')
  await click(container, 'Start')
}

/** Entry IDs come from the cached vocabulary the app wrote on first load. */
const entryIds = async (): Promise<string[]> => (await readVocabularyCache({ read: storedVocabulary, write: async () => false }))!.entries.map(entry => entry.id)
const record = (n: number, entryId: string, correct: boolean, challengeLevel: AttemptRecord['challengeLevel'] = 'multiple-choice'): AttemptRecord =>
  ({ attemptId: `old:${n}`, sessionId: 'old', entryId, recordedAt: '2026-01-01T00:00:00.000Z', correct, challengeLevel, direction: 'greek-to-english', source: 'normal-cycle' })
async function seeded(correct = 7, wrong = 3) {
  const storage = new MemoryStorage()
  await unmount(await mount(storage)) // writes the vocabulary cache
  const ids = await entryIds()
  const records = [...Array(correct).fill(true), ...Array(wrong).fill(false)].map((c, i) => record(i + 1, ids[i % 2], c))
  await seedProgress(progressFrom(records).forms)
  return { storage, ids }
}
const unmount = async ({ root }: { root: Root }) => { await act(async () => { root.unmount() }) }

afterEach(() => document.body.replaceChildren())

test('with no progress, Statistics shows friendly copy and a route to Exercises', async () => {
  const { container } = await mount(new MemoryStorage())
  await click(container, 'Statistics')
  expect(container.textContent).toContain('No answers yet. Complete a review to see your accuracy here.')
  expect(button(container, 'Reset progress')).toBeUndefined()
  await click(container, 'Go to Study')
  expect(container.querySelector('.study')).not.toBeNull()
})

test('shows an unavailable state when the vocabulary cannot be loaded', async () => {
  const { container } = await mount(new MemoryStorage(), failingFetcher)
  await click(container, 'Statistics')
  expect(container.textContent).toContain('Statistics are unavailable')
  expect(container.textContent).not.toContain('%')
})

test('shows overall, chapter, word type and level numbers from saved progress', async () => {
  const { storage } = await seeded(7, 3)
  const { container } = await mount(storage)
  await click(container, 'Statistics')
  expect(container.textContent).toContain('70% (7 of 10)')
  // The breakdowns are folded away until opened.
  expect(container.querySelector('.collapsible-body')).toBeNull()
  expect(container.querySelector('[aria-label="By chapter"] .disclosure-row')!.textContent).toBe('By chapter2 chapters')
  expect((await openStatGroup(container, 'By challenge level')).textContent).toContain('TypingNo answers yet')
  expect((await openStatGroup(container, 'By chapter')).textContent).toContain('Insufficient data')
  expect((await openStatGroup(container, 'By direction')).textContent).toBe('Counts Meaning answers only.To GreekNo answers yetTo English70% (7 of 10)')
})

test('Statistics count the answers given since they were last open', async () => {
  const { storage } = await seeded(0, 0)
  const { container } = await mount(storage)
  await click(container, 'Statistics')
  expect(container.textContent).toContain('No answers yet')
  await click(container, 'Study')
  await startStrict(container)
  await type(container, 'wrong'); await submit(container)
  await click(container, 'Pause')
  await click(container, 'Statistics')
  expect(container.textContent).toContain('Insufficient data (1 answered)')
})

test('reset does nothing until confirmed; Cancel and Escape close the panel without deleting', async () => {
  const { storage } = await seeded()
  const { container } = await mount(storage)
  await click(container, 'Statistics')
  await click(container, 'Reset progress')
  expect(answeredCount(await stored())).toBe(10)
  const panel = container.querySelector('[role="alertdialog"]')!
  expect(panel.textContent).toContain('keeps your settings')
  expect(document.activeElement).toBe(button(container, 'Cancel'))
  await click(container, 'Cancel')
  expect(container.querySelector('[role="alertdialog"]')).toBeNull()
  expect(answeredCount(await stored())).toBe(10)
  await click(container, 'Reset progress')
  await escape()
  expect(container.querySelector('[role="alertdialog"]')).toBeNull()
  expect(answeredCount(await stored())).toBe(10)
  await click(container, 'Reset progress')
  await click(container, 'Settings') // navigating away
  await click(container, 'Statistics')
  expect(container.querySelector('[role="alertdialog"]')).toBeNull()
  expect(answeredCount(await stored())).toBe(10)
})

test('confirmed reset clears progress only and shows the empty state', async () => {
  const { storage } = await seeded()
  saveSettings({ ...defaultLearnerSettings, appearancePreference: 'dark' }, storage)
  const first = await mount(storage)
  await startStrict(first.container)
  const sessionBefore = JSON.stringify((await stored()).session)
  const cacheBefore = JSON.stringify(await storedVocabulary())
  const settingsBefore = storage.getItem(LOCAL_STATE_KEYS.settings)
  await click(first.container, 'Pause')
  await click(first.container, 'Statistics')
  await click(first.container, 'Reset progress')
  await click(first.container, 'Delete progress')
  await settle()
  expect((await stored()).forms).toEqual({})
  expect(first.container.querySelector('[role="status"]')!.textContent).toContain('No answers yet')
  expect(button(first.container, 'Reset progress')).toBeUndefined()
  expect(JSON.stringify((await stored()).session)).toBe(sessionBefore)
  expect(JSON.stringify(await storedVocabulary())).toBe(cacheBefore)
  expect(storage.getItem(LOCAL_STATE_KEYS.settings)).toBe(settingsBefore)
  expect(loadSettings(storage).appearancePreference).toBe('dark')
})

test('a failed reset shows a message and keeps the numbers', async () => {
  const { storage } = await seeded()
  const { container } = await mount(storage)
  await click(container, 'Statistics')
  const clear = vi.spyOn(IDBObjectStore.prototype, 'clear').mockImplementation(() => { throw new DOMException('closed', 'InvalidStateError') })
  await click(container, 'Reset progress')
  await click(container, 'Delete progress')
  await settle()
  expect(container.querySelector('[role="alert"]')!.textContent).toBe('Progress could not be reset')
  expect(container.textContent).toContain('70% (7 of 10)')
  expect(answeredCount(await stored())).toBe(10)
  clear.mockRestore()
})

test('opening Settings or Statistics keeps the saved session, and Resume restores the exact prompt and feedback', async () => {
  const storage = new MemoryStorage()
  const { container } = await mount(storage)
  await startStrict(container)
  await type(container, 'wrong'); await submit(container)
  const prompt = container.querySelector('#review-title')!.textContent
  expect(container.querySelector('.feedback')!.textContent).toContain('Your answer: wrong')
  const saved = JSON.stringify((await stored()).session)
  expect(saved).toContain('feedback')

  // A review shows Pause in place of the tabs.
  await click(container, 'Pause')
  await click(container, 'Settings')
  await click(container, 'Statistics')
  expect(JSON.stringify((await stored()).session)).toBe(saved)
  await click(container, 'Study')
  expect(button(container, 'Resume')).toBeDefined()
  await click(container, 'Resume')
  expect(container.querySelector('#review-title')!.textContent).toBe(prompt)
  // The verdict and expected answer come back; the typed answer is never saved, so it is not marked again.
  expect(container.querySelector('.feedback')!.textContent).toBe('Not quite. Expected answer: βιβλίο το βιβλίο, nom. sg.')
  expect(answeredCount(await stored())).toBe(1)
  await click(container, 'Next')
  expect(container.querySelector('.feedback')).toBeNull()
})

test('Exercises tab keeps the session; Begin review replaces it; no Resume without a session', async () => {
  const storage = new MemoryStorage()
  const { container } = await mount(storage)
  expect(button(container, 'Resume')).toBeUndefined()
  await startStrict(container)
  const first = ((await stored()).session as SavedSession).sessionId
  await click(container, 'Pause')
  expect(button(container, 'Resume')).toBeDefined()
  await click(container, 'Start')
  expect(((await stored()).session as SavedSession).sessionId).not.toBe(first)
})

test('a settings change after leaving a review does not stop Resume from working', async () => {
  const storage = new MemoryStorage()
  const { container } = await mount(storage)
  await startStrict(container)
  const prompt = container.querySelector('#review-title')!.textContent
  await click(container, 'Pause')
  await choose(container, 'Answer by', 'loose-answer')
  await click(container, 'Resume')
  expect(container.querySelector('#review-title')!.textContent).toBe(prompt)
})

test('Resume is hidden, and the invalid session removed, when the saved session is invalid', async () => {
  const database = await testDatabase()
  await database.writeSession('{nope' as unknown as SavedSession)
  database.close()
  const { container } = await mount(new MemoryStorage())
  expect(button(container, 'Resume')).toBeUndefined()
  expect((await stored()).session).toBeUndefined()
})

test('pressing the tab you are on resumes the saved review', async () => {
  const storage = new MemoryStorage()
  const { container } = await mount(storage)
  await startStrict(container)
  const prompt = container.querySelector('#review-title')!.textContent
  // Pause goes to Study; the Study tab there resumes.
  await click(container, 'Pause')
  await click(container, 'Study')
  expect(container.querySelector('#review-title')!.textContent).toBe(prompt)
  await click(container, 'Pause')
  await click(container, 'Statistics')
  await click(container, 'Statistics')
  expect(container.querySelector('#review-title')!.textContent).toBe(prompt)
})
