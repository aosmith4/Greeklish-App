import { describe, expect, test } from 'vitest'
import { sourcesFromRows } from './test/vocabFixture'
import { VOCABULARY_FILES, loadVocabulary, readVocabularyCache, vocabularyNetworkUrl, type VocabularySources } from './vocabulary'

const CACHE = 'greek-learning-app.vocabulary-cache.v2'
const BASE = '/Greeklish-App/vocab/'
const hello = 'hello,γεια,expression,,,,γεια,,hello,One'
const thanks = 'thanks,ευχαριστώ,expression,,,,ευχαριστώ,,thank you,One'
const one = sourcesFromRows([hello])
const two = sourcesFromRows([hello, thanks])
const invalid: VocabularySources = { ...one, 'words.csv': 'not,a,header\n' }

class MemoryStorage {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const networkUrls = VOCABULARY_FILES.map((file) => vocabularyNetworkUrl(`${BASE}${file}`))

/** Behaves like the service worker: network URLs reach the network; plain URLs are the precache. */
function fakeNetwork(opts: { network: 'offline' | VocabularySources; precached: VocabularySources }) {
  const requested: string[] = []
  const fetcher = async (url: string) => {
    requested.push(url)
    const [path, query] = url.split('?')
    const file = VOCABULARY_FILES.find((name) => path === `${BASE}${name}`)
    if (!file) return new Response('', { status: 404 })
    if (query === 'network=1') {
      if (opts.network === 'offline') throw new Error('offline')
      return new Response(opts.network[file], { status: 200 })
    }
    return new Response(opts.precached[file], { status: 200 })
  }
  return { fetcher, requested }
}

describe('cache authority', () => {
  test('the launch fetch uses the network URLs, not the precached URLs', async () => {
    const net = fakeNetwork({ network: two, precached: one })
    await loadVocabulary({ fetcher: net.fetcher, storage: new MemoryStorage(), baseUrl: BASE })
    expect(net.requested).toEqual(networkUrls)
  })

  test('older precached files never overwrite a newer valid cached catalog', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: fakeNetwork({ network: two, precached: one }).fetcher, storage, baseUrl: BASE, now: () => new Date('2026-02-01T00:00:00Z') })
    const before = storage.values.get(CACHE)
    const offline = fakeNetwork({ network: 'offline', precached: one })
    const state = await loadVocabulary({ fetcher: offline.fetcher, storage, baseUrl: BASE, now: () => new Date('2026-03-01T00:00:00Z') })
    expect(state.status).toBe('cached-fallback')
    if (state.status === 'cached-fallback') expect(state.dataset.entries).toHaveLength(2)
    expect(storage.values.get(CACHE)).toBe(before)
    expect(offline.requested.every((url) => url.endsWith('?network=1'))).toBe(true) // the precache was not even consulted
  })

  test('invalid fetched files never overwrite the cache', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: fakeNetwork({ network: two, precached: one }).fetcher, storage, baseUrl: BASE })
    const before = storage.values.get(CACHE)
    for (const bad of [invalid, sourcesFromRows([]), { ...one, 'forms.csv': '"broken' }]) {
      const state = await loadVocabulary({ fetcher: fakeNetwork({ network: bad, precached: one }).fetcher, storage, baseUrl: BASE })
      expect(state.status).toBe('cached-fallback')
      expect(storage.values.get(CACHE)).toBe(before)
    }
  })

  test('with no saved catalog and no network, the precached files are used and saved as a first fallback', async () => {
    const storage = new MemoryStorage()
    const state = await loadVocabulary({ fetcher: fakeNetwork({ network: 'offline', precached: one }).fetcher, storage, baseUrl: BASE })
    expect(state.status).toBe('cached-fallback')
    expect(readVocabularyCache(storage)?.entries).toHaveLength(1)
  })

  test('the precached files are not used for an HTTP error or invalid network files with no cache', async () => {
    const state = await loadVocabulary({ fetcher: fakeNetwork({ network: invalid, precached: one }).fetcher, storage: new MemoryStorage(), baseUrl: BASE })
    expect(state.status).toBe('first-load-failure')
  })

  test('valid network files replace an older cache', async () => {
    const storage = new MemoryStorage()
    await loadVocabulary({ fetcher: fakeNetwork({ network: one, precached: one }).fetcher, storage, baseUrl: BASE })
    await loadVocabulary({ fetcher: fakeNetwork({ network: two, precached: one }).fetcher, storage, baseUrl: BASE })
    expect(readVocabularyCache(storage)?.entries).toHaveLength(2)
  })
})
