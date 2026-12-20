import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { IDBFactory } from 'fake-indexeddb'
import { afterEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { settle, stored, storedVocabulary } from './test/database'
import { chooseOption, toggleChapter } from './test/ui'
import { LOCAL_STATE_KEYS, answeredCount, loadSettings, type SavedSession, type StorageLike } from './localState'
import { sourcesFromRows, vocabFetcher } from './test/vocabFixture'
import { readVocabularyCache, type VocabularySources } from './vocabulary'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const hello = 'hello,γεια,expression,Indeclinable,Base,,γεια,,hello,One'
const run = 'run,τρέχω,verb,Indeclinable,Base,,τρέχω,,run,Two'
const book = 'book,βιβλίο,noun,Common,Base,,βιβλίο,,book,Three'
const water = 'water,νερό,noun,Common,Base,,νερό,,water,Four'
const rows3 = [hello, run, book]
type Fetcher = (url: string) => Promise<Response>
const ok = (rows: readonly string[]): Fetcher => vocabFetcher(rows)
/** Valid sources for one word, with one file replaced. */
const withFile = (file: keyof VocabularySources, text: string): Fetcher => vocabFetcher({ ...sourcesFromRows([hello]), [file]: text })
const headerOf = (file: keyof VocabularySources) => sourcesFromRows([hello])[file].split('\n')[0]
const offline = async () => { throw new Error('offline') }
const bad: Record<string, Fetcher> = {
  offline,
  'HTTP failure': async () => new Response('', { status: 500 }),
  'one file missing': async (url: string) => url.includes('forms.csv') ? new Response('', { status: 404 }) : ok([hello])(url),
  'malformed CSV': withFile('words.csv', `${headerOf('words.csv')}\n"unterminated`),
  'invalid header': withFile('words.csv', `${headerOf('words.csv').replace('chapter', 'unit')}\nhello,γεια,hello,,expression,,invariable,one,`),
  'duplicate ID': ok([hello, hello]),
  'invalid row': withFile('words.csv', `${headerOf('words.csv')}\nhello,γεια`),
  'missing accent': ok([book.replace(',βιβλίο,,book', ',βιβλιο,,book')]),
  'header-only CSV': vocabFetcher(sourcesFromRows([])),
}

let sequence = 0
const makeRandom = (seed = 0.6180339887) => { let n = 0; return () => { n += 1; return (n * seed) % 1 } }
const base = { now: () => new Date('2026-02-03T04:05:06.000Z'), createSessionId: () => `refresh-session-${++sequence}` }

async function mount(storage: StorageLike, fetcher: Fetcher = ok(rows3), seed?: number): Promise<{ root: Root; container: HTMLElement }> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  await act(async () => { root.render(<App storage={storage} loadOptions={{ fetcher }} random={makeRandom(seed)} {...base} />) })
  await settle()
  return { root, container }
}
const unmount = async ({ root }: { root: Root }) => { await act(async () => { root.unmount() }) }
const button = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent === text) as HTMLButtonElement | undefined
const click = async (container: HTMLElement, text: string) => { const b = button(container, text); if (!b) throw new Error(`no button ${text}`); await act(async () => { b.click() }) }
const choose = chooseOption
const type = async (container: HTMLElement, text: string) => {
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const submit = async (container: HTMLElement) => { await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }) }
const toggleFilter = toggleChapter
const startStrict = async (container: HTMLElement) => {
  await choose(container, 'Answer by', 'strict-answer')
  await choose(container, 'Direction', 'english-to-greek')
  await click(container, 'Start')
}
const title = (container: HTMLElement) => container.querySelector('#review-title')?.textContent
const savedSession = async () => (await stored()).session as SavedSession
/** The saved vocabulary copy, checked and built as the app reads it. */
const savedVocabulary = async () => (await readVocabularyCache({ read: storedVocabulary, write: async () => false }))!
/** Exactly what is saved, to show that something was not touched. */
const snapshot = async () => JSON.stringify({ ...(await stored()), vocabulary: await storedVocabulary() })
const answerWrong = async (container: HTMLElement) => { await type(container, 'definitely wrong'); await submit(container) }

afterEach(() => document.body.replaceChildren())

test('valid network data replaces an older cached vocabulary and is used immediately', async () => {
  const storage = new MemoryStorage()
  await unmount(await mount(storage, ok([hello])))
  const second = await mount(storage, ok(rows3))
  expect(second.container.textContent).toContain('3 prompts')
  expect(new Set((await savedVocabulary()).entries.map(e => e.wordId)).size).toBe(3)
  await click(second.container, 'Settings')
  expect(second.container.textContent).toContain('Vocabulary is current.')
})

describe('a bad refresh keeps the cache, progress and saved session', () => {
  for (const [name, fetcher] of Object.entries(bad)) {
    test(name, async () => {
      const storage = new MemoryStorage()
      const first = await mount(storage)
      await startStrict(first.container)
      await answerWrong(first.container)
      await unmount(first)
      const before = await snapshot()
      expect(answeredCount(await stored())).toBe(1)

      const second = await mount(storage, fetcher)
      expect(second.container.textContent).toContain('Using saved vocabulary because')
      expect(title(second.container)).toBeTruthy() // the saved session reopened
      expect(await snapshot()).toBe(before)
      await click(second.container, 'Pause')
      await click(second.container, 'Settings')
      expect(second.container.textContent).toContain('Saved copy last updated')
    })
  }

  test('header-only CSV with a cache does not delete progress or session via reconciliation', async () => {
    const storage = new MemoryStorage()
    const first = await mount(storage)
    await startStrict(first.container)
    await answerWrong(first.container)
    await unmount(first)
    const second = await mount(storage, bad['header-only CSV'])
    expect(second.container.textContent).toContain('the latest vocabulary files are invalid')
    expect(answeredCount(await stored())).toBe(1)
    expect((await stored()).session).toBeDefined()
  })
})

test('first load with no cache shows the unavailable state, for each bad response, without crashing', async () => {
  for (const fetcher of Object.values(bad)) {
    globalThis.indexedDB = new IDBFactory()
    const { container, root } = await mount(new MemoryStorage(), fetcher)
    expect(container.textContent).toContain('Vocabulary unavailable')
    await unmount({ root })
    document.body.replaceChildren()
  }
})

test('added rows become selectable after a valid refresh but never join a restored queue', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  const prompt = title(first.container)
  const sessionBefore = (await savedSession())
  await unmount(first)

  const second = await mount(storage, ok([...rows3, water]), 0.1234567)
  expect(title(second.container)).toBe(prompt)
  expect((await savedSession()).eligibleEntryIds).toEqual(sessionBefore.eligibleEntryIds)
  expect((await savedSession()).queue).toEqual(sessionBefore.queue)
  await click(second.container, 'Pause')
  expect(second.container.textContent).toContain('4 prompts')
  expect(second.container.textContent).toContain('Four') // new chapter filter
  await toggleFilter(second.container, 'Four')
  expect(second.container.textContent).toContain('1 prompt')
  await click(second.container, 'Start') // a new session can include the new row
  expect(JSON.stringify((await savedSession()).eligibleEntryIds)).toContain('water')
})

test('an edited word keeps its id and progress; a removed word loses its progress and discards a session using it', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  await answerWrong(first.container)
  await click(first.container, 'Next')
  await answerWrong(first.container)
  await unmount(first)
  const answeredIds = Object.keys((await stored()).forms)
  expect(answeredIds).toHaveLength(2)

  // Ids come from words.csv, not the row's content: correcting the English keeps 'hello'. Removing 'run' drops it.
  const second = await mount(storage, ok([hello.replace(',hello,One', ',hi,One'), book]))
  const ids = (await savedVocabulary()).entries.map(e => e.id)
  expect(ids).toEqual(['hello', 'book:nom.sg.n', 'book:nom.pl.n', 'book:acc.sg.n', 'book:acc.pl.n', 'book:gen.sg.n', 'book:gen.pl.n', 'book:voc.sg.n', 'book:voc.pl.n'])
  expect(Object.keys((await stored()).forms)).toEqual(answeredIds.filter(id => id !== 'run'))
  expect(second.container.querySelector('.study')).not.toBeNull() // the session used 'run', so it is discarded
  expect((await stored()).session).toBeUndefined()
})

test('a compatible saved session survives a content refresh intact, even with a different random source', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await click(first.container, 'Start')
  const choices = Array.from(first.container.querySelectorAll('.choice')).map(c => c.textContent)
  const prompt = title(first.container)
  const sessionBefore = (await savedSession())
  await unmount(first)

  const second = await mount(storage, ok(rows3), 0.987654321)
  expect(title(second.container)).toBe(prompt)
  expect(Array.from(second.container.querySelectorAll('.choice')).map(c => c.textContent)).toEqual(choices)
  expect((await savedSession())).toEqual(sessionBefore)
})

test('launch restore keeps a session after the filter or level changed (path B)', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  const prompt = title(first.container)
  await click(first.container, 'Pause')
  await toggleFilter(first.container, 'One')
  await choose(first.container, 'Answer by', 'loose-answer')
  // Resume without a reload ignores the changed settings.
  await click(first.container, 'Resume')
  expect(title(first.container)).toBe(prompt)
  await click(first.container, 'Pause')
  await unmount(first)
  expect(loadSettings(storage).selectedChapters).toEqual(['one'])

  const second = await mount(storage, ok(rows3), 0.3)
  expect(title(second.container)).toBe(prompt) // launch still opens the review view
  await click(second.container, 'Pause')
  expect(button(second.container, 'Resume')).toBeDefined()
  await click(second.container, 'Resume')
  expect(title(second.container)).toBe(prompt)
})

test('end-to-end: wrong answer → reload → resume → continue → statistics → reset keeps settings, session and cache', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  const prompt = title(first.container)
  await answerWrong(first.container)
  expect(first.container.textContent).toContain('Next')
  await unmount(first)

  const second = await mount(storage, ok(rows3), 0.77)
  expect(title(second.container)).toBe(prompt)
  expect(second.container.textContent).toContain('Next') // feedback restored
  await click(second.container, 'Pause')
  await click(second.container, 'Resume')
  expect(title(second.container)).toBe(prompt)
  await click(second.container, 'Next')
  expect(title(second.container)).toBeTruthy()
  await answerWrong(second.container)
  expect(answeredCount(await stored())).toBe(2)

  await click(second.container, 'Pause')
  await click(second.container, 'Statistics')
  expect(second.container.textContent).toContain('Insufficient data')
  const cache = JSON.stringify(await storedVocabulary())
  const session = JSON.stringify((await stored()).session)
  const settings = storage.getItem(LOCAL_STATE_KEYS.settings)
  await click(second.container, 'Reset progress')
  await click(second.container, 'Delete progress')
  await settle()
  expect((await stored()).forms).toEqual({})
  expect(JSON.stringify(await storedVocabulary())).toBe(cache)
  expect(JSON.stringify((await stored()).session)).toBe(session)
  expect(storage.getItem(LOCAL_STATE_KEYS.settings)).toBe(settings)
  await click(second.container, 'Go to Study')
  expect(button(second.container, 'Resume')).toBeDefined()
})
