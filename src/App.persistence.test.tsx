import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test } from 'vitest'
import { App } from './App'
import { chooseOption } from './test/ui'
import { setupOf, LOCAL_STATE_KEYS, answeredCount, emptyProgress, progressFromAttempts, defaultLearnerSettings, loadProgress, loadSettings, saveProgress, saveSettings, type AttemptRecord, type LearnerSettings, type StorageLike } from './localState'
import { vocabFetcher } from './test/vocabFixture'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const threeRows = [
  'hello,γεια,expression,Indeclinable,Base,,γεια,,hello,One',
  'run,τρέχω,verb,Indeclinable,Base,,τρέχω,,run,Two',
  'book,βιβλίο,noun,Common,Base,,βιβλίο,,book,Three',
]
const fetcherFor = (rows: readonly string[]) => vocabFetcher(rows)

let sequence = 0
const makeRandom = () => { let n = 0; return () => { n += 1; return (n * 0.6180339887) % 1 } }
const base = { now: () => new Date('2026-02-03T04:05:06.000Z'), createSessionId: () => `test-session-${++sequence}` }

async function mount(storage: StorageLike, rows = threeRows, props: Partial<Parameters<typeof App>[0]> = {}): Promise<{ root: Root; container: HTMLElement }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} loadOptions={{ fetcher: fetcherFor(rows) }} random={makeRandom()} {...base} {...props} />) })
  return { root, container }
}
const button = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll('button')).find((item) => item.textContent === text) as HTMLButtonElement
const choose = chooseOption
const type = async (container: HTMLElement, text: string) => {
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const submit = async (container: HTMLElement) => { await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }) }
const startStrict = async (container: HTMLElement, direction = 'english-to-greek') => {
  await choose(container, 'Answer by', 'strict-answer')
  await choose(container, 'Direction', direction)
  await act(async () => { button(container, 'Start').click() })
}
const unmount = async ({ root }: { root: Root }) => { await act(async () => { root.unmount() }) }

afterEach(() => document.body.replaceChildren())

test('a remount restores the same unanswered typed prompt and ignores the typed draft', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  const promptText = first.container.querySelector('#review-title')!.textContent
  await type(first.container, 'half typed')
  expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).not.toContain('half typed')
  await unmount(first)

  const second = await mount(storage)
  expect(second.container.querySelector('#review-title')!.textContent).toBe(promptText)
  expect((second.container.querySelector('#typed-answer') as HTMLInputElement).value).toBe('')
  expect(second.container.querySelector('.study')).toBeNull()
  expect(loadProgress(storage)).toEqual(emptyProgress)
})

test('a remount restores a multiple-choice prompt with the same choices in the same order', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await act(async () => { button(first.container, 'Start').click() })
  const choices = Array.from(first.container.querySelectorAll('.choice')).map((item) => item.textContent)
  expect(choices).toHaveLength(3)
  await unmount(first)

  // A different random source would change the choices if restoration rebuilt them.
  const second = await mount(storage, threeRows, { random: () => 0.99 })
  expect(Array.from(second.container.querySelectorAll('.choice')).map((item) => item.textContent)).toEqual(choices)
})

test('submitting records one progress record, and a remount after the answer keeps the feedback without a second record', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  await type(first.container, 'wrong')
  await submit(first.container)
  expect(first.container.textContent).toContain('Not quite.')
  await submit(first.container)
  expect(answeredCount(loadProgress(storage))).toBe(1)
  expect(Object.values(loadProgress(storage).forms)).toEqual([{ counts: { sg: [1, 0] }, lastSeen: '2026-02-03T04:05:06.000Z', lastCorrect: false }])
  // The typed answer is marked against the expected one; it is never saved, so after a remount only the expected answer shows.
  expect(first.container.querySelector('.feedback')!.textContent).toBe('Not quite.Your answer: wrongExpected answer: βιβλίο το βιβλίο, nom. sg.')
  await unmount(first)

  const second = await mount(storage)
  expect(second.container.querySelector('.feedback')!.textContent).toBe('Not quite. Expected answer: βιβλίο το βιβλίο, nom. sg.')
  expect((second.container.querySelector('#typed-answer') as HTMLInputElement).readOnly).toBe(true)
  // During feedback the action bar holds Next in place of Submit answer.
  expect(button(second.container, 'Submit answer')).toBeUndefined()
  expect(second.container.querySelector('.action-bar')!.textContent).toBe('Next')
  expect(answeredCount(loadProgress(storage))).toBe(1)

  await act(async () => { button(second.container, 'Next').click() })
  expect(second.container.querySelector('.feedback')).toBeNull()
  expect(answeredCount(loadProgress(storage))).toBe(1)
  await unmount(second)

  const third = await mount(storage)
  expect(third.container.querySelector('.feedback')).toBeNull()
  expect(answeredCount(loadProgress(storage))).toBe(1)
})

test('a missed prompt reappears as a new attempt with its own record', async () => {
  const storage = new MemoryStorage()
  const { container } = await mount(storage, threeRows.slice(0, 1))
  // One form, so a review with a length would end after one prompt: this one has no limit.
  await choose(container, 'Session length', '0')
  await startStrict(container)
  const prompt = container.querySelector('#review-title')!.textContent
  await type(container, 'wrong'); await submit(container)
  await act(async () => { button(container, 'Next').click() })
  expect(container.querySelector('#review-title')!.textContent).toBe(prompt)
  await type(container, 'wrong again'); await submit(container)
  const progress = loadProgress(storage)
  expect(Object.values(progress.forms).map((form) => form.counts)).toEqual([{ sg: [2, 0] }])
  expect(progress.lastAttemptId).toBe('test-session-' + sequence + ':2')
})

test('leaving the review keeps the saved session, progress and settings', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  await type(first.container, 'wrong'); await submit(first.container)
  await act(async () => { button(first.container, 'Pause').click() })
  expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).not.toBeNull()
  expect(answeredCount(loadProgress(storage))).toBe(1)
  expect(loadSettings(storage)).toMatchObject({ challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek' })
  await unmount(first)
  // Launch restores the kept session, as in Phase 3.2.
  const second = await mount(storage)
  expect(second.container.querySelector('#review-title')).not.toBeNull()
})

test('starting a new session replaces the saved session and keeps progress', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  await type(first.container, 'wrong'); await submit(first.container)
  const firstSession = JSON.parse(storage.getItem(LOCAL_STATE_KEYS.savedSession)!).value.sessionId
  await unmount(first)

  const second = await mount(storage) // restores the first session
  await act(async () => { button(second.container, 'Pause').click() })
  expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).not.toBeNull()
  await act(async () => { button(second.container, 'Start').click() })
  const saved = JSON.parse(storage.getItem(LOCAL_STATE_KEYS.savedSession)!).value
  expect(saved.sessionId).not.toBe(firstSession)
  expect(saved.feedback).toBeUndefined()
  expect(answeredCount(loadProgress(storage))).toBe(1)
})

test.each([
  ['corrupt JSON', '{nope'],
  ['an unknown version', JSON.stringify({ version: 99, value: {} })],
  ['an obsolete version', JSON.stringify({ version: 1, value: { eligibleEntryIds: [], queueOrder: [], currentPosition: 0 } })],
  ['a wrong shape', JSON.stringify({ version: 2, value: { sessionId: 'x' } })],
])('shows Exercises and discards %s', async (_name, stored) => {
  const storage = new MemoryStorage()
  storage.setItem(LOCAL_STATE_KEYS.savedSession, stored)
  const { container } = await mount(storage)
  expect(container.querySelector('.study')).not.toBeNull()
  expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBeNull()
  await act(async () => { button(container, 'Start').click() })
  expect(container.querySelector('#review-title')).not.toBeNull()
})

test('discards a saved session when its vocabulary entry no longer exists', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  await unmount(first)
  const second = await mount(storage, threeRows.slice(0, 2))
  expect(second.container.querySelector('.study')).not.toBeNull()
  expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBeNull()
})

test('a vocabulary refresh keeps progress for unchanged entries and removes progress for deleted entries', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  const ids = JSON.parse(storage.getItem(LOCAL_STATE_KEYS.savedSession)!).value.eligibleEntryIds as string[]
  await unmount(first)
  const record = (n: number, entryId: string): AttemptRecord => ({ attemptId: `old:${n}`, sessionId: 'old', entryId, recordedAt: '2026-01-01T00:00:00.000Z', correct: true, challengeLevel: 'strict-answer', direction: 'greek-to-english', source: 'normal-cycle' })
  saveProgress(progressFromAttempts([record(1, ids[0]), record(2, ids[1]), record(3, 'deleted-entry')]), storage)
  storage.removeItem(LOCAL_STATE_KEYS.savedSession)

  await mount(storage)
  expect(Object.keys(loadProgress(storage).forms)).toEqual([ids[0], ids[1]])
  document.body.replaceChildren()
  await mount(storage, threeRows.slice(0, 1))
  // ids[0] is the first CSV row. Only it remains in the shorter vocabulary.
  expect(Object.keys(loadProgress(storage).forms)).toEqual([ids[0]])
})

test('review stays usable when storage fails on every read and write', async () => {
  const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }
  const { container } = await mount(broken)
  await startStrict(container)
  await type(container, 'wrong'); await submit(container)
  expect(container.textContent).toContain('Not quite.')
  await act(async () => { button(container, 'Next').click() })
  expect(container.querySelector('#review-title')).not.toBeNull()
})

test('settings behavior is unchanged by session persistence', async () => {
  const storage = new MemoryStorage()
  const original: LearnerSettings = { ...defaultLearnerSettings, appearancePreference: 'dark' }
  saveSettings(original, storage)
  const { container } = await mount(storage)
  await startStrict(container)
  // Starting keeps the chosen level and direction, and the setup for Start again; nothing else changes.
  const chosen = { ...original, challengeLevel: 'strict-answer', promptDirectionPreference: 'english-to-greek' } as const
  expect(loadSettings(storage)).toEqual({ ...chosen, recentSetups: [setupOf(chosen)] })
})

test('warns when an answer cannot be saved, and clears the warning once saving works again', async () => {
  let full = false
  const memory = new MemoryStorage()
  const storage: StorageLike = {
    getItem: (key) => memory.getItem(key),
    removeItem: (key) => memory.removeItem(key),
    setItem: (key, value) => { if (full && key !== LOCAL_STATE_KEYS.settings) throw new Error('QuotaExceededError'); memory.setItem(key, value) },
  }
  const { container } = await mount(storage)
  await startStrict(container)
  expect(container.querySelector('.save-warning')).toBeNull()
  full = true
  await type(container, 'wrong')
  await submit(container)
  expect(container.querySelector('[role="alert"].save-warning')!.textContent).toContain('can’t be saved on this device')
  full = false
  await act(async () => { button(container, 'Next').click() })
  expect(container.querySelector('.save-warning')).toBeNull()
})
