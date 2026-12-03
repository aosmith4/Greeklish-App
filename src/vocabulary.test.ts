import { readFile } from 'node:fs/promises'
import { describe, expect, test } from 'vitest'
import {
  loadVocabulary,
  parseVocabularyCsv,
  readVocabularyCache,
  stableVocabularyEntryId,
  summarizeContentStatus,
  vocabularyCsvUrl,
  type VocabularyField,
} from './vocabulary'

const headers = 'English_Lemma,Greek_Lemma,Type,Category,Form_Label,Article,Greek_Form,Pronoun,English_Form,Chapter'
const validRow = 'man,άντρας,noun,Noun Case,Nominative Singular,ο,άντρας,,man,1 - Welcome'
const validCsv = `${headers}\n${validRow}`

class MemoryStorage {
  private readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  setRaw(key: string, value: string) { this.values.set(key, value) }
}

const networkCsv = (csv: string) => async () => new Response(csv, { status: 200 })
const offline = async () => { throw new Error('offline') }

describe('vocabulary CSV validation', () => {
  test('parses the supplied CSV into 425 valid entries', async () => {
    const csv = await readFile('public/Greek Vocab.csv', 'utf8')
    const result = parseVocabularyCsv(csv)
    expect(result.diagnostics).toEqual([])
    expect(result.entries).toHaveLength(425)
    expect(result.entries.every((entry) => entry.Greek_Form.length > 0 && entry.English_Form.length > 0)).toBe(true)
  })

  test('uses stable IDs that do not depend on row order', () => {
    const first = parseVocabularyCsv(`${headers}\n${validRow}\nwoman,γυναίκα,noun,Noun Case,Nominative Singular,η,γυναίκα,,woman,1 - Welcome`)
    const reordered = parseVocabularyCsv(`${headers}\nwoman,γυναίκα,noun,Noun Case,Nominative Singular,η,γυναίκα,,woman,1 - Welcome\n${validRow}`)
    expect(reordered.entries.map((entry) => entry.id).sort()).toEqual(first.entries.map((entry) => entry.id).sort())
  })

  test('rejects malformed, duplicate, missing, and unexpected headers', () => {
    expect(parseVocabularyCsv(`Unexpected,${headers}\n${validRow}`).diagnostics.some((item) => item.message.startsWith('Unexpected header'))).toBe(true)
    expect(parseVocabularyCsv(headers.replace('Type', 'Greek_Lemma') + `\n${validRow}`).diagnostics.some((item) => item.message.startsWith('Duplicate header'))).toBe(true)
    expect(parseVocabularyCsv(headers.replace(',Chapter', '') + `\n${validRow}`).diagnostics.some((item) => item.message.startsWith('Missing required header'))).toBe(true)
  })

  test('rejects missing answers, duplicate stable IDs, and invalid CSV syntax', () => {
    expect(parseVocabularyCsv(`${headers}\nman,άντρας,noun,Noun Case,Nominative Singular,ο,,,man,1 - Welcome`).diagnostics.some((item) => item.code === 'required-value')).toBe(true)
    expect(parseVocabularyCsv(`${validCsv}\n${validRow}`).diagnostics.some((item) => item.code === 'duplicate-id')).toBe(true)
    expect(parseVocabularyCsv(`${headers}\n"unclosed,field`).diagnostics).toMatchObject([{ code: 'csv-syntax' }])
  })

  test('treats a header-only CSV (with or without trailing blank lines) as invalid', () => {
    for (const csv of [headers, `${headers}\n`, `${headers}\n\n\n`]) {
      expect(parseVocabularyCsv(csv)).toMatchObject({ entries: [], diagnostics: [{ code: 'no-entries' }] })
    }
  })

  test('supports commas, escaped quotes, and embedded newlines in quoted values', () => {
    const result = parseVocabularyCsv(`${headers}\n"hello, friend","λέξη ""quote""",expression,Category,Label,,"line one\nline two",,"say ""hello""",Chapter`)
    expect(result.diagnostics).toEqual([])
    expect(result.entries[0]).toMatchObject({ English_Lemma: 'hello, friend', Greek_Lemma: 'λέξη "quote"', Greek_Form: 'line one\nline two', English_Form: 'say "hello"' })
  })

  test('uses an unambiguous source-field serialization for IDs', () => {
    const values = Object.fromEntries((['English_Lemma', 'Greek_Lemma', 'Type', 'Category', 'Form_Label', 'Article', 'Greek_Form', 'Pronoun', 'English_Form', 'Chapter'] as VocabularyField[]).map((field) => [field, ''])) as Record<VocabularyField, string>
    expect(stableVocabularyEntryId({ ...values, English_Lemma: 'a,bc' })).not.toBe(stableVocabularyEntryId({ ...values, English_Lemma: 'a', Greek_Lemma: 'bc' }))
  })
})

describe('vocabulary cache and fallback', () => {
  test('writes and reads a successful network dataset', async () => {
    const storage = new MemoryStorage()
    const state = await loadVocabulary({ fetcher: networkCsv(validCsv), storage, now: () => new Date('2026-01-01T00:00:00.000Z'), csvUrl: '/Greeklish-App/Greek%20Vocab.csv' })
    expect(state.status).toBe('network-data')
    expect(readVocabularyCache(storage)?.entries).toHaveLength(1)
  })

  test('treats corrupt cache JSON as unavailable', async () => {
    const storage = new MemoryStorage()
    storage.setRaw('greek-learning-app.vocabulary-cache.v1', '{broken')
    expect(readVocabularyCache(storage)).toBeUndefined()
    expect((await loadVocabulary({ fetcher: offline, storage })).status).toBe('first-load-failure')
  })

  test('replaces older valid cache only after a successful refresh', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: networkCsv(validCsv), storage, now: () => new Date('2026-01-01T00:00:00.000Z') })
    const updated = `${headers}\n${validRow}\nwoman,γυναίκα,noun,Noun Case,Nominative Singular,η,γυναίκα,,woman,1 - Welcome`
    await loadVocabulary({ fetcher: networkCsv(updated), storage, now: () => new Date('2026-02-01T00:00:00.000Z') })
    expect(readVocabularyCache(storage)?.entries).toHaveLength(2)
    expect(readVocabularyCache(storage)?.loadedAt).toBe('2026-02-01T00:00:00.000Z')
  })

  test('falls back to the last valid cache when offline or when an update is malformed', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: networkCsv(validCsv), storage })
    const offlineState = await loadVocabulary({ fetcher: offline, storage })
    const invalidUpdateState = await loadVocabulary({ fetcher: networkCsv(`${headers}\n"bad`), storage })
    expect(offlineState.status).toBe('cached-fallback')
    expect(invalidUpdateState.status).toBe('cached-fallback')
    if (invalidUpdateState.status === 'cached-fallback') expect(invalidUpdateState.dataset.entries).toHaveLength(1)
  })
})

describe('bad refreshes never replace the cache', () => {
  const cachedAt = new Date('2026-01-01T00:00:00.000Z')
  const badResponses: Record<string, () => Promise<Response>> = {
    offline,
    'HTTP error': async () => new Response('nope', { status: 503 }),
    'malformed CSV': networkCsv(`${headers}\n"bad`),
    'invalid header': networkCsv(`${headers.replace('Chapter', 'Unit')}\n${validRow}`),
    'duplicate ID': networkCsv(`${validCsv}\n${validRow}`),
    'invalid row': networkCsv(`${headers}\nman,άντρας,noun`),
    'header-only CSV': networkCsv(`${headers}\n`),
  } as never

  for (const [name, fetcher] of Object.entries(badResponses)) {
    test(`${name}: uses the valid cache, byte-identical`, async () => {
      const storage = new MemoryStorage()
      await loadVocabulary({ fetcher: networkCsv(validCsv), storage, now: () => cachedAt })
      const before = storage.getItem('greek-learning-app.vocabulary-cache.v1')
      const state = await loadVocabulary({ fetcher, storage, now: () => new Date('2027-01-01T00:00:00.000Z') })
      expect(state.status).toBe('cached-fallback')
      if (state.status === 'cached-fallback') expect(state.dataset.entries).toHaveLength(1)
      expect(storage.getItem('greek-learning-app.vocabulary-cache.v1')).toBe(before)
    })

    test(`${name}: with no cache reports first-load failure and writes nothing`, async () => {
      const storage = new MemoryStorage()
      expect((await loadVocabulary({ fetcher, storage })).status).toBe('first-load-failure')
      expect(storage.getItem('greek-learning-app.vocabulary-cache.v1')).toBeNull()
    })
  }

  test('summarizes status with a plain reason and the cache time', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: networkCsv(validCsv), storage, now: () => cachedAt })
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: offline, storage }))).toMatchObject({ source: 'cached', cachedAt: cachedAt.toISOString(), reason: expect.stringContaining('offline') })
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: async () => new Response('', { status: 404 }), storage })).reason).toContain('404')
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: networkCsv(headers), storage })).reason).toContain('invalid')
    expect(summarizeContentStatus(await loadVocabulary({ fetcher: networkCsv(validCsv), storage }))).toMatchObject({ source: 'current' })
  })

  test('editing any field of a row gives it a new ID, so its progress is removed on reconcile', () => {
    const original = parseVocabularyCsv(validCsv).entries[0]
    const edited = parseVocabularyCsv(validCsv.replace(',man,1 - Welcome', ',gentleman,1 - Welcome')).entries[0]
    expect(edited.id).not.toBe(original.id)
  })
})

test('builds a Vite base-path-safe runtime CSV URL', () => {
  expect(vocabularyCsvUrl('/Greeklish-App/')).toBe('/Greeklish-App/Greek%20Vocab.csv')
})
