import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'
import { MemoryVocabularyCache } from './test/vocabularyCache'
import { sourcesFromRows, vocabFetcher } from './test/vocabFixture'
import {
  buildVocabularyEntries,
  loadVocabulary,
  readVocabularyCache,
  summarizeContentStatus,
  vocabularyBaseUrl,
  type VocabularySources,
} from './vocabulary'

const hello = 'hello,γεια,expression,,,,γεια,,hello,One'
const thanks = 'thanks,ευχαριστώ,expression,,,,ευχαριστώ,,thank you,One'
const valid = sourcesFromRows([hello])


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
  test('writes and reads a successful network dataset', async () => {
    const cache = new MemoryVocabularyCache()
    const state = await loadVocabulary({ fetcher: serve(valid), cache, now: () => new Date('2026-01-01T00:00:00.000Z') })
    expect(state.status).toBe('network-data')
    expect((await readVocabularyCache(cache))?.entries).toHaveLength(1)
  })

  test('says when the copy could not be saved, and still uses the network data', async () => {
    const cache = new MemoryVocabularyCache()
    cache.write = async () => false
    const state = await loadVocabulary({ fetcher: serve(valid), cache })
    expect(state.status).toBe('network-data')
    expect(state.diagnostics.map((item) => item.code)).toEqual(['cache-write'])
  })

  test('treats corrupt cache JSON as unavailable', async () => {
    const cache = new MemoryVocabularyCache()
    cache.setRaw('{broken')
    expect(await readVocabularyCache(cache)).toBeUndefined()
    expect((await loadVocabulary({ fetcher: offline, cache })).status).toBe('first-load-failure')
  })

  test('ignores a cache whose files no longer validate', async () => {
    const cache = new MemoryVocabularyCache()
    cache.setRaw(JSON.stringify({ version: 2, cachedAt: '2026-01-01T00:00:00.000Z', sourceUrl: '/', sources: replaceFile('words.csv', 'nonsense') }))
    expect(await readVocabularyCache(cache)).toBeUndefined()
  })

  test('replaces older valid cache only after a successful refresh', async () => {
    const cache = new MemoryVocabularyCache()
    await loadVocabulary({ fetcher: serve(valid), cache, now: () => new Date('2026-01-01T00:00:00.000Z') })
    await loadVocabulary({ fetcher: serve(sourcesFromRows([hello, thanks])), cache, now: () => new Date('2026-02-01T00:00:00.000Z') })
    expect((await readVocabularyCache(cache))?.entries).toHaveLength(2)
    expect((await readVocabularyCache(cache))?.loadedAt).toBe('2026-02-01T00:00:00.000Z')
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
      const cache = new MemoryVocabularyCache()
      await loadVocabulary({ fetcher: serve(valid), cache, now: () => cachedAt })
      const before = cache.serialized()
      const state = await loadVocabulary({ fetcher, cache, now: () => new Date('2027-01-01T00:00:00.000Z') })
      expect(state.status).toBe('cached-fallback')
      if (state.status === 'cached-fallback') expect(state.dataset.entries).toHaveLength(1)
      expect(cache.serialized()).toBe(before)
    })

    test(`${name}: with no cache reports first-load failure and writes nothing`, async () => {
      const cache = new MemoryVocabularyCache()
      const state = await loadVocabulary({ fetcher, cache })
      expect(state.status).toBe('first-load-failure')
      expect(cache.serialized()).toBeNull()
    })
  }

  test('summarizes status with a plain reason and the cache time', async () => {
    const cache = new MemoryVocabularyCache()
    await loadVocabulary({ fetcher: serve(valid), cache, now: () => cachedAt })
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: offline, cache }))).toMatchObject({ source: 'cached', cachedAt: cachedAt.toISOString(), reason: expect.stringContaining('offline') })
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: async () => new Response('', { status: 404 }), cache })).reason).toContain('404')
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: serve(sourcesFromRows([])), cache })).reason).toContain('invalid')
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: serve(valid), cache }))).toMatchObject({ source: 'current' })
  })
})

test('builds a Vite base-path-safe vocabulary directory URL', () => {
  expect(vocabularyBaseUrl('/Greeklish-App/')).toBe('/Greeklish-App/vocab/')
  expect(vocabularyBaseUrl('/Greeklish-App')).toBe('/Greeklish-App/vocab/')
})
