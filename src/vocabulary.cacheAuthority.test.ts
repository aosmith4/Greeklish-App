import { describe, expect, test } from 'vitest'
import { loadVocabulary, readVocabularyCache, vocabularyNetworkUrl } from './vocabulary'

const headers = 'English_Lemma,Greek_Lemma,Type,Category,Form_Label,Article,Greek_Form,Pronoun,English_Form,Chapter'
const csvOf = (...rows: string[]) => `${headers}\n${rows.join('\n')}`
const man = 'man,άντρας,noun,Noun Case,Nominative Singular,ο,άντρας,,man,1 - Welcome'
const woman = 'woman,γυναίκα,noun,Noun Case,Nominative Singular,η,γυναίκα,,woman,1 - Welcome'
const CSV_URL = '/Greeklish-App/Greek%20Vocab.csv'

class MemoryStorage {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
}

/** Behaves like the service worker: the network URL reaches the network; the plain URL is the precache. */
function fakeNetwork(opts: { network: 'offline' | string; precached: string }) {
  const requested: string[] = []
  const fetcher = async (url: string) => {
    requested.push(url)
    if (url === vocabularyNetworkUrl(CSV_URL)) {
      if (opts.network === 'offline') throw new Error('offline')
      return new Response(opts.network, { status: 200 })
    }
    return new Response(opts.precached, { status: 200 })
  }
  return { fetcher, requested }
}

describe('cache authority', () => {
  test('the launch fetch uses the network URL, not the precached CSV URL', async () => {
    const net = fakeNetwork({ network: csvOf(man, woman), precached: csvOf(man) })
    await loadVocabulary({ fetcher: net.fetcher, storage: new MemoryStorage(), csvUrl: CSV_URL })
    expect(net.requested).toEqual([`${CSV_URL}?network=1`])
  })

  test('an older precached CSV never overwrites a newer valid cached catalog', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: fakeNetwork({ network: csvOf(man, woman), precached: csvOf(man) }).fetcher, storage, csvUrl: CSV_URL, now: () => new Date('2026-02-01T00:00:00Z') })
    const before = storage.values.get('greek-learning-app.vocabulary-cache.v1')
    const offline = fakeNetwork({ network: 'offline', precached: csvOf(man) })
    const state = await loadVocabulary({ fetcher: offline.fetcher, storage, csvUrl: CSV_URL, now: () => new Date('2026-03-01T00:00:00Z') })
    expect(state.status).toBe('cached-fallback')
    if (state.status === 'cached-fallback') expect(state.dataset.entries).toHaveLength(2)
    expect(storage.values.get('greek-learning-app.vocabulary-cache.v1')).toBe(before)
    expect(offline.requested).toEqual([`${CSV_URL}?network=1`]) // the precache was not even consulted
  })

  test('an invalid fetched CSV never overwrites the cache', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: fakeNetwork({ network: csvOf(man, woman), precached: csvOf(man) }).fetcher, storage, csvUrl: CSV_URL })
    const before = storage.values.get('greek-learning-app.vocabulary-cache.v1')
    for (const bad of [headers, `${headers}\n"broken`, csvOf('too,few')]) {
      const state = await loadVocabulary({ fetcher: fakeNetwork({ network: bad, precached: csvOf(man) }).fetcher, storage, csvUrl: CSV_URL })
      expect(state.status).toBe('cached-fallback')
      expect(storage.values.get('greek-learning-app.vocabulary-cache.v1')).toBe(before)
    }
  })

  test('with no saved catalog and no network, the precached CSV is used and saved as a first fallback', async () => {
    const storage = new MemoryStorage()
    const state = await loadVocabulary({ fetcher: fakeNetwork({ network: 'offline', precached: csvOf(man) }).fetcher, storage, csvUrl: CSV_URL })
    expect(state.status).toBe('cached-fallback')
    expect(readVocabularyCache(storage)?.entries).toHaveLength(1)
  })

  test('the precached CSV is not used for an HTTP error or an invalid network CSV with no cache', async () => {
    const invalid = await loadVocabulary({ fetcher: fakeNetwork({ network: headers, precached: csvOf(man) }).fetcher, storage: new MemoryStorage(), csvUrl: CSV_URL })
    expect(invalid.status).toBe('first-load-failure')
  })

  test('a valid network CSV replaces an older cache', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: fakeNetwork({ network: csvOf(man), precached: csvOf(man) }).fetcher, storage, csvUrl: CSV_URL })
    await loadVocabulary({ fetcher: fakeNetwork({ network: csvOf(man, woman), precached: csvOf(man) }).fetcher, storage, csvUrl: CSV_URL })
    expect(readVocabularyCache(storage)?.entries).toHaveLength(2)
  })
})
