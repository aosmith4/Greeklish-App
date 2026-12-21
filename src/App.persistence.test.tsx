import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, expect, test, vi } from 'vitest'
import { App } from './App'
import { UNSAVED_NOTE } from './components/types'
import { seedProgress, settle, stored, testDatabase } from './test/database'
import { chooseOption } from './test/ui'
import { setupOf, LOCAL_STATE_KEYS, answeredCount, defaultLearnerSettings, loadSettings, saveSettings, type LearnerSettings, type SavedSession, type StorageLike } from './localState'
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
  await settle()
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
  expect(JSON.stringify((await stored()).session)).not.toContain('half typed')
  await unmount(first)

  const second = await mount(storage)
  expect(second.container.querySelector('#review-title')!.textContent).toBe(promptText)
  expect((second.container.querySelector('#typed-answer') as HTMLInputElement).value).toBe('')
  expect(second.container.querySelector('.study')).toBeNull()
  expect(await stored()).toMatchObject({ forms: {} })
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
  expect(answeredCount(await stored())).toBe(1)
  // A miss: the run starts at 0 and the form is due the next day (3 February 2026 is day 20487).
  expect(Object.values((await stored()).forms)).toEqual([{ c: { sg: [1, 0] }, s: { r: [0, 20488] } }])
  // The typed answer is marked against the expected one; it is never saved, so after a remount only the expected answer
  // shows. Count as correct is offered in the visit the answer was given, not after a remount.
  expect(first.container.querySelector('.feedback')!.textContent).toBe('Not quite.Your answer: wrongExpected answer: βιβλίο το βιβλίο, nom. sg.Count as correct')
  await unmount(first)

  const second = await mount(storage)
  expect(second.container.querySelector('.feedback')!.textContent).toBe('Not quite. Expected answer: βιβλίο το βιβλίο, nom. sg.')
  expect((second.container.querySelector('#typed-answer') as HTMLInputElement).readOnly).toBe(true)
  // During feedback the action bar holds Next in place of Submit answer.
  expect(button(second.container, 'Submit answer')).toBeUndefined()
  expect(second.container.querySelector('.action-bar')!.textContent).toBe('Next')
  expect(answeredCount(await stored())).toBe(1)

  await act(async () => { button(second.container, 'Next').click() })
  expect(second.container.querySelector('.feedback')).toBeNull()
  expect(answeredCount(await stored())).toBe(1)
  await unmount(second)

  const third = await mount(storage)
  expect(third.container.querySelector('.feedback')).toBeNull()
  expect(answeredCount(await stored())).toBe(1)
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
  const progress = await stored()
  expect(Object.values(progress.forms).map((form) => form.c)).toEqual([{ sg: [2, 0] }])
  expect(progress.lastAttemptId).toBe('test-session-' + sequence + ':2')
})

test('leaving the review keeps the saved session, progress and settings', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  await type(first.container, 'wrong'); await submit(first.container)
  await act(async () => { button(first.container, 'Pause').click() })
  expect((await stored()).session).toBeDefined()
  expect(answeredCount(await stored())).toBe(1)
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
  const firstSession = ((await stored()).session as SavedSession).sessionId
  await unmount(first)

  const second = await mount(storage) // restores the first session
  await act(async () => { button(second.container, 'Pause').click() })
  expect((await stored()).session).toBeDefined()
  await act(async () => { button(second.container, 'Start').click() })
  const saved = (await stored()).session as SavedSession
  expect(saved.sessionId).not.toBe(firstSession)
  expect(saved.feedback).toBeUndefined()
  expect(answeredCount(await stored())).toBe(1)
})

test.each([
  ['text', '{nope'],
  ['a versioned wrapper', { version: 2, value: {} }],
  ['an obsolete shape', { eligibleEntryIds: [], queueOrder: [], currentPosition: 0 }],
  ['a wrong shape', { sessionId: 'x' }],
])('shows Exercises and discards a saved review that is %s', async (_name, record) => {
  const database = await testDatabase()
  await database.writeSession(record as unknown as SavedSession)
  database.close()
  const { container } = await mount(new MemoryStorage())
  expect(container.querySelector('.study')).not.toBeNull()
  expect((await stored()).session).toBeUndefined()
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
  expect((await stored()).session).toBeUndefined()
})

test('a vocabulary refresh keeps progress for unchanged entries and removes progress for deleted entries', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  const ids = ((await stored()).session as SavedSession).eligibleEntryIds
  await unmount(first)
  const form = { c: { se: [1, 1] as const }, s: { r: [1, 20000] as const } }
  await seedProgress({ [ids[0]]: form, [ids[1]]: form, 'deleted-entry': form })
  const database = await testDatabase()
  await database.writeSession(undefined)
  database.close()

  await mount(storage)
  expect(Object.keys((await stored()).forms)).toEqual([ids[0], ids[1]])
  document.body.replaceChildren()
  await mount(storage, threeRows.slice(0, 1))
  // ids[0] is the first CSV row. Only it remains in the shorter vocabulary.
  expect(Object.keys((await stored()).forms)).toEqual([ids[0]])
})

test('review stays usable when settings storage fails on every read and write', async () => {
  const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }
  const { container } = await mount(broken)
  await startStrict(container)
  await type(container, 'wrong'); await submit(container)
  expect(container.textContent).toContain('Not quite.')
  await act(async () => { button(container, 'Next').click() })
  expect(container.querySelector('#review-title')).not.toBeNull()
})

test('when the database cannot be opened, the app says so, reviews still work and the answer is only kept in memory', async () => {
  const { container } = await mount(new MemoryStorage(), threeRows, { database: Promise.resolve(undefined) })
  expect(container.querySelector('[role="alert"].save-warning')!.textContent).toBe(UNSAVED_NOTE)
  await startStrict(container)
  await type(container, 'wrong'); await submit(container)
  await settle()
  expect(container.textContent).toContain('Not quite.')
  // One warning, not a second one for the answer that was not saved.
  expect(container.querySelectorAll('.save-warning')).toHaveLength(1)
  await act(async () => { button(container, 'Next').click() })
  expect(container.querySelector('#review-title')).not.toBeNull()
  await act(async () => { button(container, 'Pause').click() })
  await act(async () => { button(container, 'Settings').click() })
  expect(container.querySelector('.saving-status')!.textContent).toBe(UNSAVED_NOTE)
})

test('the old localStorage records are removed at the first launch, and settings are kept', async () => {
  const storage = new MemoryStorage()
  saveSettings({ ...defaultLearnerSettings, appearancePreference: 'dark', challengeLevel: 'strict-answer' }, storage)
  const old = ['greek-learning-app.local-state.progress.v1', 'greek-learning-app.local-state.saved-session.v1', 'greek-learning-app.vocabulary-cache.v2', 'greek-learning-app.vocabulary-cache.v1']
  for (const key of old) storage.setItem(key, JSON.stringify({ version: 3, value: { forms: { x: {} } } }))
  const { container } = await mount(storage)
  expect(old.map((key) => storage.getItem(key))).toEqual([null, null, null, null])
  expect(loadSettings(storage)).toMatchObject({ appearancePreference: 'dark', challengeLevel: 'strict-answer' })
  expect(container.querySelector('.study')).not.toBeNull()
  expect(button(container, 'Resume')).toBeUndefined()
  expect(await stored()).toEqual({ forms: {}, session: undefined })
  expect(storage.getItem(LOCAL_STATE_KEYS.settings)).not.toBeNull()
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
  const { container } = await mount(new MemoryStorage(), threeRows.slice(0, 1))
  await choose(container, 'Session length', '0')
  await startStrict(container)
  await settle()
  expect(container.querySelector('.save-warning')).toBeNull()
  // The database refuses every write, as when the device is out of space.
  const originalPut = IDBObjectStore.prototype.put
  const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
    if (this.name === 'session') throw new DOMException('full', 'QuotaExceededError')
    return originalPut.apply(this, args)
  })
  await type(container, 'wrong')
  await submit(container)
  await settle()
  expect(container.querySelector('[role="alert"].save-warning')!.textContent).toContain('can’t be saved on this device')
  expect(answeredCount(await stored())).toBe(0)
  put.mockRestore()
  await act(async () => { button(container, 'Next').click() })
  await settle()
  expect(container.querySelector('.save-warning')).toBeNull()
  // The answer that could not be saved is saved with the next one.
  await type(container, 'wrong again'); await submit(container)
  expect(answeredCount(await stored())).toBe(2)
})
