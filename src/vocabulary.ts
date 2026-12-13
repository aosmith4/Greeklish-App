import { PARADIGMS, featureKey, formId, type Features, type PartOfSpeech } from './vocab/grammar'
import { readVocabularyData, type VocabularyIssue } from './vocab/vocabularyData'

/** The three files that make up the vocabulary, served from `<base>vocab/`. See docs/vocabulary-model.md. */
export const VOCABULARY_FILES = ['chapters.csv', 'words.csv', 'forms.csv'] as const
export type VocabularyFile = (typeof VOCABULARY_FILES)[number]
export type VocabularySources = { readonly [F in VocabularyFile]: string }

/**
 * One reviewable form of a word. Every prompt, progress record and saved queue refers to
 * one of these by `id`, which is the word ID plus the form's grammar (see `formId`).
 */
export interface VocabularyEntry {
  readonly id: string
  readonly wordId: string
  readonly greek: string
  /** Other accepted Greek spellings. */
  readonly alt: readonly string[]
  readonly english: string
  readonly features: Features
  readonly pos: PartOfSpeech
  /** Chapter id from chapters.csv, or '' for a word outside every chapter. */
  readonly chapter: string
  readonly chapterTitle: string
  /** Position of the chapter in display order; words without a chapter sort last. */
  readonly chapterOrder: number
  readonly tags: readonly string[]
  /** The word's dictionary form and meaning, for feedback and grouping. */
  readonly wordGreek: string
  readonly wordEnglish: string
  readonly englishNote: string
  /** True for the form the book lists (φίλος, μιλάω). */
  readonly isDictionaryForm: boolean
}

export interface VocabularyDataset {
  readonly entries: readonly VocabularyEntry[]
  readonly loadedAt: string
  readonly sourceUrl: string
}

export type ContentDiagnosticCode = 'network' | 'http' | 'invalid-data' | 'no-entries' | 'cache-write' | 'cache-fallback'

export interface ContentDiagnostic {
  readonly code: ContentDiagnosticCode
  readonly message: string
  readonly file?: VocabularyFile
  readonly line?: number
}

export type VocabularyLoadState =
  | { readonly status: 'loading'; readonly diagnostics: readonly ContentDiagnostic[] }
  | { readonly status: 'network-data'; readonly dataset: VocabularyDataset; readonly diagnostics: readonly ContentDiagnostic[] }
  | { readonly status: 'cached-fallback'; readonly dataset: VocabularyDataset; readonly diagnostics: readonly ContentDiagnostic[] }
  | { readonly status: 'first-load-failure'; readonly diagnostics: readonly ContentDiagnostic[] }

export const initialVocabularyLoadState: VocabularyLoadState = { status: 'loading', diagnostics: [] }

/** The cache holds the three source files as fetched; they are validated again whenever they are read. */
const CACHE_KEY = 'greek-learning-app.vocabulary-cache.v2'
const LEGACY_CACHE_KEY = 'greek-learning-app.vocabulary-cache.v1'
const CACHE_VERSION = 2

interface VocabularyCacheRecord {
  readonly version: number
  readonly cachedAt: string
  readonly sourceUrl: string
  readonly sources: VocabularySources
}

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem?(key: string): void
}

interface FetchResponse {
  readonly ok: boolean
  readonly status: number
  text(): Promise<string>
}

export interface LoadVocabularyOptions {
  readonly fetcher?: (url: string) => Promise<FetchResponse>
  readonly storage?: StorageLike
  readonly now?: () => Date
  /** Directory URL the three files are served from; defaults to `<base>vocab/`. */
  readonly baseUrl?: string
}

export function vocabularyBaseUrl(basePath = import.meta.env.BASE_URL): string {
  return `${basePath.endsWith('/') ? basePath : `${basePath}/`}vocab/`
}

/**
 * Cache authority: the validated localStorage catalog is authoritative. The launch fetch uses this URL, which the
 * service worker does not precache (the precache key is the plain URL), so it always reaches the network and a
 * deployed vocabulary edit arrives on the next launch without a service-worker update. The plain, precached URLs are
 * read only when the network is unreachable and there is no valid saved catalog.
 */
export function vocabularyNetworkUrl(fileUrl: string): string {
  return `${fileUrl}${fileUrl.includes('?') ? '&' : '?'}network=1`
}

/** Validates the three files and builds review entries. Any issue makes the whole vocabulary unusable. */
export function buildVocabularyEntries(sources: VocabularySources): { readonly entries: readonly VocabularyEntry[]; readonly diagnostics: readonly ContentDiagnostic[] } {
  const data = readVocabularyData(sources['chapters.csv'], sources['words.csv'], sources['forms.csv'])
  if (data.issues.length > 0) return { entries: [], diagnostics: data.issues.map(toDiagnostic) }
  const chapterIndex = new Map(data.chapters.map((chapter, index) => [chapter.id, { title: chapter.title, order: index }]))
  const words = new Map(data.words.map((word) => [word.id, word]))
  const entries = data.forms.map((form): VocabularyEntry => {
    const word = words.get(form.wordId)!
    const chapter = word.chapter ? chapterIndex.get(word.chapter) : undefined
    const dictionary = PARADIGMS[word.paradigm].dictionary
    const dictionaryKey = featureKey(word.gender ? { ...dictionary, gender: word.gender } : dictionary)
    return {
      id: formId(word.id, form.features),
      wordId: word.id,
      greek: form.greek,
      alt: form.alt,
      english: form.english,
      features: form.features,
      pos: word.pos,
      chapter: word.chapter ?? '',
      chapterTitle: chapter?.title ?? 'No chapter',
      chapterOrder: chapter?.order ?? data.chapters.length,
      tags: word.tags,
      wordGreek: word.greek,
      wordEnglish: word.english,
      englishNote: word.englishNote,
      isDictionaryForm: featureKey(form.features) === dictionaryKey,
    }
  })
  if (entries.length === 0) return { entries: [], diagnostics: [{ code: 'no-entries', message: 'The vocabulary has no forms.' }] }
  return { entries, diagnostics: [] }
}

function toDiagnostic(issue: VocabularyIssue): ContentDiagnostic {
  return { code: 'invalid-data', message: issue.message, file: `${issue.file}.csv`, ...(issue.line ? { line: issue.line } : {}) }
}

export function readVocabularyCache(storage: StorageLike | undefined): VocabularyDataset | undefined {
  if (!storage) return undefined
  try {
    const serialized = storage.getItem(CACHE_KEY)
    if (!serialized) return undefined
    const record: unknown = JSON.parse(serialized)
    if (!isCacheRecord(record)) return undefined
    const built = buildVocabularyEntries(record.sources)
    if (built.diagnostics.length > 0) return undefined
    return { entries: built.entries, loadedAt: record.cachedAt, sourceUrl: record.sourceUrl }
  } catch {
    return undefined
  }
}

class HttpError { constructor(readonly status: number) {} }
class InvalidData {}

async function fetchSources(fetcher: NonNullable<LoadVocabularyOptions['fetcher']>, baseUrl: string, network: boolean): Promise<VocabularySources> {
  const texts = await Promise.all(VOCABULARY_FILES.map(async (file) => {
    const url = `${baseUrl}${file}`
    const response = await fetcher(network ? vocabularyNetworkUrl(url) : url)
    if (!response.ok) throw new HttpError(response.status)
    return response.text()
  }))
  return Object.fromEntries(VOCABULARY_FILES.map((file, index) => [file, texts[index]])) as VocabularySources
}

function writeCache(storage: StorageLike | undefined, dataset: VocabularyDataset, sources: VocabularySources): void {
  storage?.setItem(CACHE_KEY, JSON.stringify({ version: CACHE_VERSION, cachedAt: dataset.loadedAt, sourceUrl: dataset.sourceUrl, sources } satisfies VocabularyCacheRecord))
  // The single-CSV cache from before the structured vocabulary can never be used again.
  try { storage?.removeItem?.(LEGACY_CACHE_KEY) } catch { /* harmless */ }
}

export async function loadVocabulary(options: LoadVocabularyOptions = {}): Promise<VocabularyLoadState> {
  const storage = options.storage ?? getBrowserStorage()
  const baseUrl = options.baseUrl ?? vocabularyBaseUrl()
  const now = options.now ?? (() => new Date())
  const diagnostics: ContentDiagnostic[] = []
  const fetcher = options.fetcher ?? ((url: string) => fetch(url, { cache: 'no-cache' }))

  try {
    const sources = await fetchSources(fetcher, baseUrl, true)
    const built = buildVocabularyEntries(sources)
    if (built.diagnostics.length > 0) {
      diagnostics.push(...built.diagnostics)
      throw new InvalidData()
    }
    const dataset: VocabularyDataset = { entries: built.entries, loadedAt: now().toISOString(), sourceUrl: baseUrl }
    try {
      writeCache(storage, dataset, sources)
    } catch {
      diagnostics.push({ code: 'cache-write', message: 'Current vocabulary was loaded, but could not be saved for offline use.' })
    }
    return { status: 'network-data', dataset, diagnostics }
  } catch (error) {
    if (diagnostics.length === 0) {
      diagnostics.push(error instanceof HttpError
        ? { code: 'http', message: `Vocabulary request failed with HTTP ${error.status}.` }
        : { code: 'network', message: 'Vocabulary could not be loaded from the network.' })
    }
    const cached = readVocabularyCache(storage)
    if (cached) return { status: 'cached-fallback', dataset: cached, diagnostics: [...diagnostics, { code: 'cache-fallback', message: 'Using the last valid saved vocabulary.' }] }
    // Offline with no saved catalog: the vocabulary precached with the app is the only fallback.
    if (diagnostics[0]?.code === 'network') {
      const bundled = await loadBundledVocabulary(fetcher, baseUrl, storage, now)
      if (bundled) return { status: 'cached-fallback', dataset: bundled, diagnostics: [...diagnostics, { code: 'cache-fallback', message: 'Using the vocabulary bundled with the app.' }] }
    }
    return { status: 'first-load-failure', diagnostics }
  }
}

async function loadBundledVocabulary(fetcher: NonNullable<LoadVocabularyOptions['fetcher']>, baseUrl: string, storage: StorageLike | undefined, now: () => Date): Promise<VocabularyDataset | undefined> {
  try {
    const sources = await fetchSources(fetcher, baseUrl, false)
    const built = buildVocabularyEntries(sources)
    if (built.diagnostics.length > 0) return undefined
    const dataset: VocabularyDataset = { entries: built.entries, loadedAt: now().toISOString(), sourceUrl: baseUrl }
    // Never overwrite: save only when there is still no valid catalog.
    if (!readVocabularyCache(storage)) {
      try { writeCache(storage, dataset, sources) } catch { /* in-memory use still works */ }
    }
    return dataset
  } catch {
    return undefined
  }
}

export interface ContentStatusSummary {
  readonly source: 'current' | 'cached' | 'unavailable' | 'loading'
  /** Plain-language reason the latest vocabulary could not be used. Empty when current. */
  readonly reason: string
  /** ISO timestamp of the cached vocabulary, when the cache is in use. */
  readonly cachedAt?: string
}

/** Turns a load state into a short, non-technical status for Settings and the fallback banner. */
export function summarizeContentStatus(state: VocabularyLoadState): ContentStatusSummary {
  if (state.status === 'loading') return { source: 'loading', reason: '' }
  if (state.status === 'network-data') return { source: 'current', reason: '' }
  const http = state.diagnostics.find((item) => item.code === 'http')
  const invalid = state.diagnostics.some((item) => item.code === 'invalid-data' || item.code === 'no-entries')
  const reason = http
    ? `the server answered with an error (${http.message.match(/HTTP (\d+)/)?.[1] ?? 'HTTP error'})`
    : invalid ? 'the latest vocabulary files are invalid'
      : 'the device appears to be offline or the server could not be reached'
  return state.status === 'cached-fallback'
    ? { source: 'cached', reason, cachedAt: state.dataset.loadedAt }
    : { source: 'unavailable', reason }
}

function getBrowserStorage(): StorageLike | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage } catch { return undefined }
}

function isCacheRecord(value: unknown): value is VocabularyCacheRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<VocabularyCacheRecord>
  return record.version === CACHE_VERSION && typeof record.cachedAt === 'string' && typeof record.sourceUrl === 'string'
    && Boolean(record.sources) && VOCABULARY_FILES.every((file) => typeof record.sources?.[file] === 'string')
}
