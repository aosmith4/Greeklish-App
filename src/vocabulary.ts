export const VOCABULARY_FIELDS = [
  'English_Lemma',
  'Greek_Lemma',
  'Type',
  'Category',
  'Form_Label',
  'Article',
  'Greek_Form',
  'Pronoun',
  'English_Form',
  'Chapter',
] as const

export type VocabularyField = (typeof VOCABULARY_FIELDS)[number]

export type VocabularyEntry = Readonly<Record<VocabularyField, string> & { id: string }>

export interface VocabularyDataset {
  readonly entries: readonly VocabularyEntry[]
  readonly loadedAt: string
  readonly sourceUrl: string
}

export type ContentDiagnosticCode =
  | 'network'
  | 'http'
  | 'csv-syntax'
  | 'headers'
  | 'row-columns'
  | 'required-value'
  | 'duplicate-id'
  | 'no-entries'
  | 'cache-read'
  | 'cache-write'
  | 'cache-fallback'

export interface ContentDiagnostic {
  readonly code: ContentDiagnosticCode
  readonly message: string
  readonly row?: number
  readonly field?: VocabularyField
}

export type VocabularyLoadState =
  | { readonly status: 'loading'; readonly diagnostics: readonly ContentDiagnostic[] }
  | { readonly status: 'network-data'; readonly dataset: VocabularyDataset; readonly diagnostics: readonly ContentDiagnostic[] }
  | { readonly status: 'cached-fallback'; readonly dataset: VocabularyDataset; readonly diagnostics: readonly ContentDiagnostic[] }
  | { readonly status: 'first-load-failure'; readonly diagnostics: readonly ContentDiagnostic[] }

export const initialVocabularyLoadState: VocabularyLoadState = { status: 'loading', diagnostics: [] }

const CACHE_KEY = 'greek-learning-app.vocabulary-cache.v1'
const CACHE_VERSION = 1

interface VocabularyCacheRecord {
  readonly version: number
  readonly cachedAt: string
  readonly sourceUrl: string
  readonly entries: readonly VocabularyEntry[]
}

interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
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
  readonly csvUrl?: string
}

export function vocabularyCsvUrl(basePath = import.meta.env.BASE_URL): string {
  const normalizedBasePath = basePath.endsWith('/') ? basePath : `${basePath}/`
  return `${normalizedBasePath}Greek%20Vocab.csv`
}

/**
 * Cache authority: the validated localStorage catalog is authoritative. The launch fetch uses this URL, which the
 * service worker does not precache (the precache key is the plain CSV URL), so it always reaches the network and a
 * deployed CSV edit arrives on the next launch without a service-worker update. The plain, precached CSV URL is read
 * only when the network is unreachable and there is no valid saved catalog.
 */
export function vocabularyNetworkUrl(csvUrl: string): string {
  return `${csvUrl}${csvUrl.includes('?') ? '&' : '?'}network=1`
}

export function stableVocabularyEntryId(values: Readonly<Record<VocabularyField, string>>): string {
  // Length-prefixing makes every field boundary explicit, including commas and newlines.
  return `v1:${VOCABULARY_FIELDS.map((field) => `${values[field].length}:${values[field]}`).join('')}`
}

export function parseVocabularyCsv(csv: string): { readonly entries: readonly VocabularyEntry[]; readonly diagnostics: readonly ContentDiagnostic[] } {
  const parsedRows = parseCsv(csv)
  if ('diagnostic' in parsedRows) return { entries: [], diagnostics: [parsedRows.diagnostic] }

  const rows = parsedRows.rows.filter((row) => row.some((value) => value.length > 0))
  if (rows.length === 0) return { entries: [], diagnostics: [{ code: 'headers', message: 'The vocabulary CSV has no header row.' }] }

  const headerDiagnostics = validateHeaders(rows[0])
  if (headerDiagnostics.length > 0) return { entries: [], diagnostics: headerDiagnostics }

  const entries: VocabularyEntry[] = []
  const ids = new Set<string>()
  const diagnostics: ContentDiagnostic[] = []

  rows.slice(1).forEach((row, index) => {
    const rowNumber = index + 2
    if (row.length !== VOCABULARY_FIELDS.length) {
      diagnostics.push({ code: 'row-columns', row: rowNumber, message: `Row ${rowNumber} has ${row.length} columns; expected ${VOCABULARY_FIELDS.length}.` })
      return
    }

    const source = Object.fromEntries(VOCABULARY_FIELDS.map((field, fieldIndex) => [field, row[fieldIndex]])) as Record<VocabularyField, string>
    for (const field of ['Greek_Form', 'English_Form'] as const) {
      if (source[field].length === 0) diagnostics.push({ code: 'required-value', row: rowNumber, field, message: `Row ${rowNumber} is missing required ${field}.` })
    }

    const id = stableVocabularyEntryId(source)
    if (ids.has(id)) diagnostics.push({ code: 'duplicate-id', row: rowNumber, message: `Row ${rowNumber} duplicates an earlier vocabulary entry.` })
    ids.add(id)
    entries.push({ ...source, id })
  })

  // A header-only file is never usable: accepting it would replace the cache with nothing.
  if (diagnostics.length === 0 && entries.length === 0) diagnostics.push({ code: 'no-entries', message: 'The vocabulary CSV has a header row but no vocabulary entries.' })
  return diagnostics.length > 0 ? { entries: [], diagnostics } : { entries, diagnostics: [] }
}

export function readVocabularyCache(storage: StorageLike | undefined): VocabularyDataset | undefined {
  if (!storage) return undefined
  try {
    const serialized = storage.getItem(CACHE_KEY)
    if (!serialized) return undefined
    const record: unknown = JSON.parse(serialized)
    if (!isCacheRecord(record)) return undefined
    return { entries: record.entries, loadedAt: record.cachedAt, sourceUrl: record.sourceUrl }
  } catch {
    return undefined
  }
}

export async function loadVocabulary(options: LoadVocabularyOptions = {}): Promise<VocabularyLoadState> {
  const storage = options.storage ?? getBrowserStorage()
  const csvUrl = options.csvUrl ?? vocabularyCsvUrl()
  const now = options.now ?? (() => new Date())
  const diagnostics: ContentDiagnostic[] = []
  const fetcher = options.fetcher ?? ((url: string) => fetch(url, { cache: 'no-cache' }))

  try {
    const response = await fetcher(vocabularyNetworkUrl(csvUrl))
    if (!response.ok) throw { kind: 'http', status: response.status }
    const parsed = parseVocabularyCsv(await response.text())
    if (parsed.diagnostics.length > 0) {
      diagnostics.push(...parsed.diagnostics)
      throw { kind: 'invalid' }
    }

    const dataset: VocabularyDataset = { entries: parsed.entries, loadedAt: now().toISOString(), sourceUrl: csvUrl }
    try {
      storage?.setItem(CACHE_KEY, JSON.stringify({ version: CACHE_VERSION, cachedAt: dataset.loadedAt, sourceUrl: csvUrl, entries: dataset.entries } satisfies VocabularyCacheRecord))
    } catch {
      diagnostics.push({ code: 'cache-write', message: 'Current vocabulary was loaded, but could not be saved for offline use.' })
    }
    return { status: 'network-data', dataset, diagnostics }
  } catch (error) {
    if (diagnostics.length === 0) {
      diagnostics.push(isHttpError(error)
        ? { code: 'http', message: `Vocabulary request failed with HTTP ${error.status}.` }
        : { code: 'network', message: 'Vocabulary could not be loaded from the network.' })
    }
    const cached = readVocabularyCache(storage)
    if (cached) return { status: 'cached-fallback', dataset: cached, diagnostics: [...diagnostics, { code: 'cache-fallback', message: 'Using the last valid saved vocabulary.' }] }
    // Offline with no saved catalog: the vocabulary precached with the app is the only fallback.
    if (diagnostics[0]?.code === 'network') {
      const bundled = await loadBundledVocabulary(fetcher, csvUrl, storage, now)
      if (bundled) return { status: 'cached-fallback', dataset: bundled, diagnostics: [...diagnostics, { code: 'cache-fallback', message: 'Using the vocabulary bundled with the app.' }] }
    }
    return { status: 'first-load-failure', diagnostics }
  }
}

async function loadBundledVocabulary(fetcher: NonNullable<LoadVocabularyOptions['fetcher']>, csvUrl: string, storage: StorageLike | undefined, now: () => Date): Promise<VocabularyDataset | undefined> {
  try {
    const response = await fetcher(csvUrl)
    if (!response.ok) return undefined
    const parsed = parseVocabularyCsv(await response.text())
    if (parsed.diagnostics.length > 0) return undefined
    const dataset: VocabularyDataset = { entries: parsed.entries, loadedAt: now().toISOString(), sourceUrl: csvUrl }
    // Never overwrite: save only when there is still no valid catalog.
    if (!readVocabularyCache(storage)) {
      try { storage?.setItem(CACHE_KEY, JSON.stringify({ version: CACHE_VERSION, cachedAt: dataset.loadedAt, sourceUrl: csvUrl, entries: dataset.entries } satisfies VocabularyCacheRecord)) } catch { /* in-memory use still works */ }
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

const INVALID_CODES: readonly ContentDiagnosticCode[] = ['csv-syntax', 'headers', 'row-columns', 'required-value', 'duplicate-id', 'no-entries']

/** Turns a load state into a short, non-technical status for Settings and the fallback banner. */
export function summarizeContentStatus(state: VocabularyLoadState): ContentStatusSummary {
  if (state.status === 'loading') return { source: 'loading', reason: '' }
  if (state.status === 'network-data') return { source: 'current', reason: '' }
  const http = state.diagnostics.find((item) => item.code === 'http')
  const invalid = state.diagnostics.some((item) => INVALID_CODES.includes(item.code))
  const reason = http
    ? `the server answered with an error (${http.message.match(/HTTP (\d+)/)?.[1] ?? 'HTTP error'})`
    : invalid ? 'the latest vocabulary file is invalid'
      : 'the device appears to be offline or the server could not be reached'
  return state.status === 'cached-fallback'
    ? { source: 'cached', reason, cachedAt: state.dataset.loadedAt }
    : { source: 'unavailable', reason }
}

function validateHeaders(headers: readonly string[]): ContentDiagnostic[] {
  const diagnostics: ContentDiagnostic[] = []
  const seen = new Set<string>()
  for (const header of headers) {
    if (seen.has(header)) diagnostics.push({ code: 'headers', message: `Duplicate header: ${header}.` })
    seen.add(header)
    if (!(VOCABULARY_FIELDS as readonly string[]).includes(header)) diagnostics.push({ code: 'headers', message: `Unexpected header: ${header}.` })
  }
  for (const field of VOCABULARY_FIELDS) if (!seen.has(field)) diagnostics.push({ code: 'headers', field, message: `Missing required header: ${field}.` })
  if (headers.length !== VOCABULARY_FIELDS.length) diagnostics.push({ code: 'headers', message: `Expected exactly ${VOCABULARY_FIELDS.length} headers; found ${headers.length}.` })
  return diagnostics
}

function parseCsv(input: string): { readonly rows: readonly string[][] } | { readonly diagnostic: ContentDiagnostic } {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let afterQuote = false
  let rowStarted = false
  const csv = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input

  const finishRow = () => { row.push(field); rows.push(row); row = []; field = ''; rowStarted = false; afterQuote = false }
  for (let index = 0; index < csv.length; index += 1) {
    const character = csv[index]
    if (quoted) {
      if (character === '"') {
        if (csv[index + 1] === '"') { field += '"'; index += 1 } else { quoted = false; afterQuote = true }
      } else field += character
      continue
    }
    if (afterQuote) {
      if (character === ',') { row.push(field); field = ''; afterQuote = false; rowStarted = true; continue }
      if (character === '\r' && csv[index + 1] === '\n') { finishRow(); index += 1; continue }
      if (character === '\n') { finishRow(); continue }
      return { diagnostic: { code: 'csv-syntax', message: `Invalid character after closing quote at character ${index + 1}.` } }
    }
    if (character === '"') {
      if (field.length !== 0) return { diagnostic: { code: 'csv-syntax', message: `Unexpected quote in an unquoted field at character ${index + 1}.` } }
      quoted = true; rowStarted = true; continue
    }
    if (character === ',') { row.push(field); field = ''; rowStarted = true; continue }
    if (character === '\r' && csv[index + 1] === '\n') { finishRow(); index += 1; continue }
    if (character === '\n') { finishRow(); continue }
    field += character; rowStarted = true
  }
  if (quoted) return { diagnostic: { code: 'csv-syntax', message: 'CSV ended before a quoted field was closed.' } }
  if (rowStarted || row.length > 0 || field.length > 0) finishRow()
  return { rows }
}

function getBrowserStorage(): StorageLike | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage } catch { return undefined }
}

function isCacheRecord(value: unknown): value is VocabularyCacheRecord {
  if (!value || typeof value !== 'object') return false
  const record = value as Partial<VocabularyCacheRecord>
  if (record.version !== CACHE_VERSION || typeof record.cachedAt !== 'string' || typeof record.sourceUrl !== 'string' || !Array.isArray(record.entries)) return false
  return record.entries.every((entry) => {
    if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string') return false
    const source = entry as VocabularyEntry
    return VOCABULARY_FIELDS.every((field) => typeof source[field] === 'string')
      && source.Greek_Form.length > 0
      && source.English_Form.length > 0
      && source.id === stableVocabularyEntryId(source)
  })
}

function isHttpError(value: unknown): value is { readonly kind: 'http'; readonly status: number } {
  return Boolean(value && typeof value === 'object' && 'kind' in value && 'status' in value && value.kind === 'http' && typeof value.status === 'number')
}
