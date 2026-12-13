/**
 * Test helpers that build the three vocabulary files (chapters, words, forms) and serve them by URL.
 * Fixture rows keep the compact legacy shape `English,Greek,Type,…,Greek_Form,…,English_Form,Chapter`
 * so tests stay short. Each row becomes one word with the default paradigm for nouns (all eight forms
 * spelled like the dictionary form) and the invariable paradigm for everything else.
 */
import { toCsv } from '../vocab/csv'
import { CHAPTER_COLUMNS, FORM_COLUMNS, WORD_COLUMNS } from '../vocab/vocabularyData'
import { VOCABULARY_FILES, type VocabularyEntry, type VocabularySources } from '../vocabulary'

const NOUN_SLOTS = ['nom', 'acc', 'gen', 'voc'].flatMap((grammaticalCase) => ['sg', 'pl'].map((number) => ({ case: grammaticalCase, number })))

export const slugOf = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x'

/** Converts legacy fixture rows into the three source files. The word id is the slugged English lemma. */
export function sourcesFromRows(rows: readonly string[]): VocabularySources {
  const chapters = new Map<string, string>()
  const words: string[][] = []
  const forms: string[][] = []
  for (const row of rows) {
    const [english, greek, type, , , , greekForm, , englishForm, chapterTitle] = row.split(',')
    const chapter = /^\d+$/.test(chapterTitle) ? chapterTitle : slugOf(chapterTitle)
    if (chapterTitle) chapters.set(chapter, chapterTitle)
    const id = slugOf(english)
    const noun = type === 'noun'
    words.push(WORD_COLUMNS.map((column) => ({ id, greek, english, pos: type, gender: noun ? 'n' : '', paradigm: noun ? '' : 'invariable', chapter: chapterTitle ? chapter : '' } as Record<string, string>)[column] ?? ''))
    const slots = noun ? NOUN_SLOTS.map((slot) => ({ ...slot, gender: 'n' })) : [{}]
    for (const slot of slots) {
      forms.push(FORM_COLUMNS.map((column) => ({ word_id: id, greek: greekForm, english: englishForm, ...slot } as Record<string, string>)[column] ?? ''))
    }
  }
  return {
    'chapters.csv': toCsv([[...CHAPTER_COLUMNS], ...[...chapters].map(([id, title]) => [id, title])]),
    'words.csv': toCsv([[...WORD_COLUMNS], ...words]),
    'forms.csv': toCsv([[...FORM_COLUMNS], ...forms]),
  }
}

/** A fetcher that serves the given sources (network or precached URL) and answers 404 for anything else. */
export function vocabFetcher(rowsOrSources: readonly string[] | VocabularySources) {
  const sources = Array.isArray(rowsOrSources) ? sourcesFromRows(rowsOrSources as readonly string[]) : rowsOrSources as VocabularySources
  return async (url: string) => {
    const file = VOCABULARY_FILES.find((name) => url.split('?')[0].endsWith(`/${name}`) || url.split('?')[0] === name)
    return file ? new Response(sources[file], { status: 200 }) : new Response('', { status: 404 })
  }
}

/** A minimal invariable entry for engine and selection unit tests. */
export function testEntry(id: string, overrides: Partial<VocabularyEntry> = {}): VocabularyEntry {
  return {
    id, wordId: id, greek: `Ελληνικά ${id}`, alt: [], english: `English ${id}`, features: {}, pos: 'expression',
    chapter: '1', chapterTitle: 'One', chapterOrder: 0, tags: [], wordGreek: `Ελληνικά ${id}`, wordEnglish: `English ${id}`,
    englishNote: '', isDictionaryForm: true, ...overrides,
  }
}
