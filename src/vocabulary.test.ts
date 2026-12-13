import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { sourcesFromRows, vocabFetcher } from './test/vocabFixture'
import {
  buildVocabularyEntries,
  loadVocabulary,
  readVocabularyCache,
  summarizeContentStatus,
  vocabularyBaseUrl,
  type VocabularySources,
} from './vocabulary'

const CACHE = 'greek-learning-app.vocabulary-cache.v2'
const hello = 'hello,γεια,expression,,,,γεια,,hello,One'
const thanks = 'thanks,ευχαριστώ,expression,,,,ευχαριστώ,,thank you,One'
const valid = sourcesFromRows([hello])

class MemoryStorage {
  private readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
  setRaw(key: string, value: string) { this.values.set(key, value) }
}

const serve = (sources: VocabularySources) => vocabFetcher(sources)
const offline = async () => { throw new Error('offline') }
const replaceFile = (file: keyof VocabularySources, text: string): VocabularySources => ({ ...valid, [file]: text })
const header = (file: keyof VocabularySources) => valid[file].split('\n')[0]

const published = (): VocabularySources => {
  const file = (name: string) => readFileSync(resolve(process.cwd(), 'public/vocab', name), 'utf8')
  return { 'chapters.csv': file('chapters.csv'), 'words.csv': file('words.csv'), 'forms.csv': file('forms.csv') }
}

describe('building entries', () => {
  test('builds one entry per form of the published vocabulary', () => {
    const { entries, diagnostics } = buildVocabularyEntries(published())
    expect(diagnostics).toEqual([])
    expect(entries.length).toBeGreaterThan(400)
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length)
    const filos = entries.find((entry) => entry.id === 'filos:acc.pl.m')!
    expect(filos).toMatchObject({ greek: 'φίλους', english: 'friends', wordGreek: 'φίλος', englishNote: 'male', chapter: '2', chapterTitle: 'Communicate', isDictionaryForm: false })
    expect(entries.find((entry) => entry.id === 'filos:nom.sg.m')?.isDictionaryForm).toBe(true)
  })

  test('form ids come from the word id and grammar, so editing text keeps them', () => {
    const edited = buildVocabularyEntries(sourcesFromRows([hello.replace(',hello,One', ',hi there,One')])).entries
    expect(edited.map((entry) => entry.id)).toEqual(buildVocabularyEntries(valid).entries.map((entry) => entry.id))
  })

  test('reports validation problems with their file and line', () => {
    const { entries, diagnostics } = buildVocabularyEntries(replaceFile('forms.csv', `${header('forms.csv')}\nhello,γεια,,,,,,,,,,`))
    expect(entries).toEqual([])
    expect(diagnostics).toContainEqual({ code: 'invalid-data', message: 'english is required', file: 'forms.csv', line: 2 })
  })

  test('treats header-only files as having no entries', () => {
    expect(buildVocabularyEntries(sourcesFromRows([])).diagnostics).toEqual([{ code: 'no-entries', message: 'The vocabulary has no forms.' }])
  })
})

describe('vocabulary cache and fallback', () => {
  test('writes and reads a successful network dataset, and removes the old single-file cache', async () => {
    const storage = new MemoryStorage()
    storage.setRaw('greek-learning-app.vocabulary-cache.v1', '{"old":true}')
    const state = await loadVocabulary({ fetcher: serve(valid), storage, now: () => new Date('2026-01-01T00:00:00.000Z') })
    expect(state.status).toBe('network-data')
    expect(readVocabularyCache(storage)?.entries).toHaveLength(1)
    expect(storage.getItem('greek-learning-app.vocabulary-cache.v1')).toBeNull()
  })

  test('treats corrupt cache JSON as unavailable', async () => {
    const storage = new MemoryStorage()
    storage.setRaw(CACHE, '{broken')
    expect(readVocabularyCache(storage)).toBeUndefined()
    expect((await loadVocabulary({ fetcher: offline, storage })).status).toBe('first-load-failure')
  })

  test('ignores a cache whose files no longer validate', () => {
    const storage = new MemoryStorage()
    storage.setRaw(CACHE, JSON.stringify({ version: 2, cachedAt: '2026-01-01T00:00:00.000Z', sourceUrl: '/', sources: replaceFile('words.csv', 'nonsense') }))
    expect(readVocabularyCache(storage)).toBeUndefined()
  })

  test('replaces older valid cache only after a successful refresh', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: serve(valid), storage, now: () => new Date('2026-01-01T00:00:00.000Z') })
    await loadVocabulary({ fetcher: serve(sourcesFromRows([hello, thanks])), storage, now: () => new Date('2026-02-01T00:00:00.000Z') })
    expect(readVocabularyCache(storage)?.entries).toHaveLength(2)
    expect(readVocabularyCache(storage)?.loadedAt).toBe('2026-02-01T00:00:00.000Z')
  })
})

describe('bad refreshes never replace the cache', () => {
  const cachedAt = new Date('2026-01-01T00:00:00.000Z')
  const badResponses: Record<string, (url: string) => Promise<Response>> = {
    offline,
    'HTTP error': async () => new Response('nope', { status: 503 }),
    'one file missing': async (url) => url.includes('chapters.csv') ? new Response('', { status: 404 }) : serve(valid)(url),
    'malformed CSV': serve(replaceFile('words.csv', `${header('words.csv')}\n"bad`)),
    'invalid header': serve(replaceFile('forms.csv', valid['forms.csv'].replace('english', 'meaning'))),
    'duplicate ID': serve(sourcesFromRows([hello, hello])),
    'invalid row': serve(replaceFile('words.csv', `${header('words.csv')}\nhello,γεια`)),
    'wrong accent': serve(sourcesFromRows([thanks.replace(/ευχαριστώ/g, 'ευχαριστω')])),
    'header-only files': serve(sourcesFromRows([])),
  }

  for (const [name, fetcher] of Object.entries(badResponses)) {
    test(`${name}: uses the valid cache, byte-identical`, async () => {
      const storage = new MemoryStorage()
      await loadVocabulary({ fetcher: serve(valid), storage, now: () => cachedAt })
      const before = storage.getItem(CACHE)
      const state = await loadVocabulary({ fetcher, storage, now: () => new Date('2027-01-01T00:00:00.000Z') })
      expect(state.status).toBe('cached-fallback')
      if (state.status === 'cached-fallback') expect(state.dataset.entries).toHaveLength(1)
      expect(storage.getItem(CACHE)).toBe(before)
    })

    test(`${name}: with no cache reports first-load failure and writes nothing`, async () => {
      const storage = new MemoryStorage()
      const state = await loadVocabulary({ fetcher, storage })
      expect(state.status).toBe('first-load-failure')
      expect(storage.getItem(CACHE)).toBeNull()
    })
  }

  test('summarizes status with a plain reason and the cache time', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: serve(valid), storage, now: () => cachedAt })
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: offline, storage }))).toMatchObject({ source: 'cached', cachedAt: cachedAt.toISOString(), reason: expect.stringContaining('offline') })
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: async () => new Response('', { status: 404 }), storage })).reason).toContain('404')
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: serve(sourcesFromRows([])), storage })).reason).toContain('invalid')
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: serve(valid), storage }))).toMatchObject({ source: 'current' })
  })
})

test('builds a Vite base-path-safe vocabulary directory URL', () => {
  expect(vocabularyBaseUrl('/Greeklish-App/')).toBe('/Greeklish-App/vocab/')
  expect(vocabularyBaseUrl('/Greeklish-App')).toBe('/Greeklish-App/vocab/')
})
