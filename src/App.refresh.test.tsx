import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, test } from 'vitest'
import { App } from './App'
import { LOCAL_STATE_KEYS, loadProgress, loadSettings, type StorageLike } from './localState'
import { sourcesFromRows, vocabFetcher } from './test/vocabFixture'
import { readVocabularyCache, type VocabularySources } from './vocabulary'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const CACHE = 'greek-learning-app.vocabulary-cache.v2'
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
  return { root, container }
}
const unmount = async ({ root }: { root: Root }) => { await act(async () => { root.unmount() }) }
const button = (container: HTMLElement, text: string) => Array.from(container.querySelectorAll('button')).find(item => item.textContent === text) as HTMLButtonElement | undefined
const click = async (container: HTMLElement, text: string) => { const b = button(container, text); if (!b) throw new Error(`no button ${text}`); await act(async () => { b.click() }) }
const choose = async (container: HTMLElement, label: string, value: string) => {
  const select = container.querySelector(`select[aria-label="${label}"]`) as HTMLSelectElement
  await act(async () => { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })) })
}
const type = async (container: HTMLElement, text: string) => {
  const input = container.querySelector('#typed-answer') as HTMLInputElement
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const submit = async (container: HTMLElement) => { await act(async () => { (container.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) }) }
const toggleFilter = async (container: HTMLElement, label: string) => {
  const box = Array.from(container.querySelectorAll('label.check-option')).find(item => item.textContent === label)!.querySelector('input')!
  await act(async () => { box.click() })
}
const startStrict = async (container: HTMLElement) => {
  await choose(container, 'Challenge level', 'strict-answer')
  await choose(container, 'Prompt direction', 'english-to-greek')
  await click(container, 'Begin review')
}
const title = (container: HTMLElement) => container.querySelector('#review-title')?.textContent
const savedSession = (storage: MemoryStorage) => JSON.parse(storage.getItem(LOCAL_STATE_KEYS.savedSession)!).value
const answerWrong = async (container: HTMLElement) => { await type(container, 'definitely wrong'); await submit(container) }

afterEach(() => document.body.replaceChildren())

test('valid network data replaces an older cached vocabulary and is used immediately', async () => {
  const storage = new MemoryStorage()
  await unmount(await mount(storage, ok([hello])))
  const second = await mount(storage, ok(rows3))
  expect(second.container.textContent).toContain('3 eligible entries')
  expect(new Set(readVocabularyCache(storage)!.entries.map(e => e.wordId)).size).toBe(3)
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
      const cache = storage.getItem(CACHE)
      const progress = storage.getItem(LOCAL_STATE_KEYS.progress)
      const session = storage.getItem(LOCAL_STATE_KEYS.savedSession)
      expect(loadProgress(storage)).toHaveLength(1)

      const second = await mount(storage, fetcher)
      expect(second.container.textContent).toContain('Using saved vocabulary because')
      expect(title(second.container)).toBeTruthy() // the saved session reopened
      expect(storage.getItem(CACHE)).toBe(cache)
      expect(storage.getItem(LOCAL_STATE_KEYS.progress)).toBe(progress)
      expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBe(session)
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
    expect(loadProgress(storage)).toHaveLength(1)
    expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).not.toBeNull()
  })
})

test('first load with no cache shows the unavailable state, for each bad response, without crashing', async () => {
  for (const fetcher of Object.values(bad)) {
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
  const sessionBefore = savedSession(storage)
  await unmount(first)

  const second = await mount(storage, ok([...rows3, water]), 0.1234567)
  expect(title(second.container)).toBe(prompt)
  expect(savedSession(storage).eligibleEntryIds).toEqual(sessionBefore.eligibleEntryIds)
  expect(savedSession(storage).queue).toEqual(sessionBefore.queue)
  await click(second.container, 'Exercises')
  expect(second.container.textContent).toContain('4 eligible entries')
  expect(second.container.textContent).toContain('Four') // new chapter filter
  await toggleFilter(second.container, 'Four')
  expect(second.container.textContent).toContain('1 eligible entry')
  await click(second.container, 'Begin review') // a new session can include the new row
  expect(JSON.stringify(savedSession(storage).eligibleEntryIds)).toContain('water')
})

test('an edited word keeps its id and progress; a removed word loses its progress and discards a session using it', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  await answerWrong(first.container)
  await click(first.container, 'Next')
  await answerWrong(first.container)
  await unmount(first)
  const answeredIds = loadProgress(storage).map(r => r.entryId)
  expect(answeredIds).toHaveLength(2)

  // Ids come from words.csv, not the row's content: correcting the English keeps 'hello'. Removing 'run' drops it.
  const second = await mount(storage, ok([hello.replace(',hello,One', ',hi,One'), book]))
  const ids = readVocabularyCache(storage)!.entries.map(e => e.id)
  expect(ids).toEqual(['hello', 'book:nom.sg.n', 'book:nom.pl.n', 'book:acc.sg.n', 'book:acc.pl.n', 'book:gen.sg.n', 'book:gen.pl.n', 'book:voc.sg.n', 'book:voc.pl.n'])
  expect(loadProgress(storage).map(r => r.entryId)).toEqual(answeredIds.filter(id => id !== 'run'))
  expect(second.container.textContent).toContain('Choose what to practise') // the session used 'run', so it is discarded
  expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBeNull()
})

test('a compatible saved session survives a content refresh intact, even with a different random source', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await click(first.container, 'Begin review')
  const choices = Array.from(first.container.querySelectorAll('.choice')).map(c => c.textContent)
  const prompt = title(first.container)
  const sessionBefore = savedSession(storage)
  await unmount(first)

  const second = await mount(storage, ok(rows3), 0.987654321)
  expect(title(second.container)).toBe(prompt)
  expect(Array.from(second.container.querySelectorAll('.choice')).map(c => c.textContent)).toEqual(choices)
  expect(savedSession(storage)).toEqual(sessionBefore)
})

test('launch restore keeps a session after the filter or level changed (path B)', async () => {
  const storage = new MemoryStorage()
  const first = await mount(storage)
  await startStrict(first.container)
  const prompt = title(first.container)
  await click(first.container, 'Exercises')
  await toggleFilter(first.container, 'One')
  await choose(first.container, 'Challenge level', 'loose-answer')
  // Resume without a reload ignores the changed settings.
  await click(first.container, 'Resume review')
  expect(title(first.container)).toBe(prompt)
  await click(first.container, 'Exercises')
  await unmount(first)
  expect(loadSettings(storage).selectedChapters).toEqual(['one'])

  const second = await mount(storage, ok(rows3), 0.3)
  expect(title(second.container)).toBe(prompt) // launch still opens the review view
  await click(second.container, 'Exercises')
  expect(button(second.container, 'Resume review')).toBeDefined()
  await click(second.container, 'Resume review')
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
  await click(second.container, 'Exercises')
  await click(second.container, 'Resume review')
  expect(title(second.container)).toBe(prompt)
  await click(second.container, 'Next')
  expect(title(second.container)).toBeTruthy()
  await answerWrong(second.container)
  expect(loadProgress(storage)).toHaveLength(2)

  await click(second.container, 'Statistics')
  expect(second.container.textContent).toContain('Insufficient data')
  const cache = storage.getItem(CACHE)
  const session = storage.getItem(LOCAL_STATE_KEYS.savedSession)
  const settings = storage.getItem(LOCAL_STATE_KEYS.settings)
  await click(second.container, 'Reset progress')
  await click(second.container, 'Delete progress')
  expect(loadProgress(storage)).toEqual([])
  expect(storage.getItem(CACHE)).toBe(cache)
  expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBe(session)
  expect(storage.getItem(LOCAL_STATE_KEYS.settings)).toBe(settings)
  await click(second.container, 'Go to Exercises')
  expect(button(second.container, 'Resume review')).toBeDefined()
})
