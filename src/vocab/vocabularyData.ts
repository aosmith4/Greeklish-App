/**
 * Reads and validates chapters.csv, words.csv and forms.csv (see docs/vocabulary-model.md).
 * Used by `npm run check-vocab` and by the app's vocabulary loader (src/vocabulary.ts). Free of browser and Node APIs.
 */
import { parseCsv } from './csv.ts'
import {
  DEFAULT_PARADIGM, FEATURES, FEATURE_VALUES, PARADIGMS, PARTS_OF_SPEECH, GENDERS, featureKey,
  type Feature, type Features, type Gender, type ParadigmName, type PartOfSpeech,
} from './grammar.ts'
import { accentProblem, containsGreek, greekWords, isGreekText } from './greekText.ts'

export const WORD_COLUMNS = ['id', 'greek', 'english', 'english_note', 'pos', 'gender', 'paradigm', 'chapter', 'tags'] as const
export const CHAPTER_COLUMNS = ['id', 'title'] as const
export const FORM_COLUMNS = ['word_id', 'greek', 'alt', 'case', 'number', 'gender', 'tense', 'voice', 'mood', 'person', 'emphasis', 'english'] as const

export interface Chapter {
  /** A book chapter number ("3") or a name for a group outside the book's numbering ("numbers"). */
  readonly id: string
  readonly title: string
  /** Set when the id is a book chapter number. */
  readonly number?: number
}

export interface Word {
  readonly id: string
  readonly greek: string
  readonly english: string
  readonly englishNote: string
  readonly pos: PartOfSpeech
  readonly gender?: Gender
  readonly paradigm: ParadigmName
  readonly chapter?: string
  readonly tags: readonly string[]
}

export interface Form {
  readonly wordId: string
  readonly greek: string
  readonly alt: readonly string[]
  readonly features: Features
  readonly english: string
}

export interface VocabularyIssue {
  readonly file: 'chapters' | 'words' | 'forms'
  /** 1-based line in the CSV file (the header is line 1). */
  readonly line?: number
  readonly message: string
}

export interface VocabularyData {
  readonly chapters: readonly Chapter[]
  readonly words: readonly Word[]
  readonly forms: readonly Form[]
}

export interface VocabularyReadResult extends VocabularyData {
  readonly issues: readonly VocabularyIssue[]
}

const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/
const TAG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

type Row<C extends string> = { readonly [K in C]: string } & { readonly line: number }

function readTable<C extends string>(file: VocabularyIssue['file'], csv: string, columns: readonly C[], issues: VocabularyIssue[]): Row<C>[] {
  const parsed = parseCsv(csv)
  if ('diagnostic' in parsed) {
    issues.push({ file, message: parsed.diagnostic.message })
    return []
  }
  const [header, ...rows] = parsed.rows
  if (!header || header.join(',') !== columns.join(',')) {
    issues.push({ file, line: 1, message: `Header must be exactly: ${columns.join(',')}` })
    return []
  }
  const result: Row<C>[] = []
  rows.forEach((row, index) => {
    const line = index + 2
    if (row.every((value) => value.trim() === '')) return
    if (row.length !== columns.length) {
      issues.push({ file, line, message: `Has ${row.length} columns; expected ${columns.length}` })
      return
    }
    const record = Object.fromEntries(columns.map((column, columnIndex) => [column, row[columnIndex].trim()])) as { [K in C]: string }
    result.push({ ...record, line })
  })
  return result
}

function checkGreek(file: VocabularyIssue['file'], line: number, field: string, text: string, issues: VocabularyIssue[]) {
  if (!isGreekText(text)) {
    issues.push({ file, line, message: `${field} "${text}" must contain only Greek letters and punctuation` })
    return
  }
  const words = greekWords(text)
  for (const [index, word] of words.entries()) {
    const problem = accentProblem(word, words[index + 1])
    if (problem) issues.push({ file, line, message: `${field}: ${problem}` })
  }
}

/** Parses the three files and reports every problem found. Data is returned even when there are issues. */
export function readVocabularyData(chaptersCsv: string, wordsCsv: string, formsCsv: string): VocabularyReadResult {
  const issues: VocabularyIssue[] = []
  const chapters: Chapter[] = []
  for (const row of readTable('chapters', chaptersCsv, CHAPTER_COLUMNS, issues)) {
    const at = (message: string) => issues.push({ file: 'chapters', line: row.line, message })
    if (!ID_PATTERN.test(row.id)) at(`id "${row.id}" must be a chapter number or lowercase Latin letters, digits and single hyphens`)
    else if (chapters.some((chapter) => chapter.id === row.id)) at(`Duplicate chapter "${row.id}"`)
    else if (!row.title) at('title is required')
    else chapters.push({ id: row.id, title: row.title, ...(/^[1-9][0-9]*$/.test(row.id) ? { number: Number(row.id) } : {}) })
  }
  // Book chapters in number order, then named chapters in file order.
  chapters.sort((first, second) => first.number === undefined || second.number === undefined
    ? Number(first.number === undefined) - Number(second.number === undefined)
    : first.number - second.number)
  const words: Word[] = []
  const wordsById = new Map<string, Word>()

  for (const row of readTable('words', wordsCsv, WORD_COLUMNS, issues)) {
    const at = (message: string) => issues.push({ file: 'words', line: row.line, message })
    if (!ID_PATTERN.test(row.id)) at(`id "${row.id}" must be lowercase Latin letters, digits and single hyphens`)
    else if (wordsById.has(row.id)) at(`Duplicate id "${row.id}"`)
    if (!row.greek) at('greek is required')
    else checkGreek('words', row.line, 'greek', row.greek, issues)
    if (!row.english) at('english is required')
    else if (containsGreek(row.english)) at(`english "${row.english}" contains Greek letters`)
    if (containsGreek(row.english_note)) at(`english_note "${row.english_note}" contains Greek letters`)

    const pos = row.pos as PartOfSpeech
    if (!PARTS_OF_SPEECH.includes(pos)) { at(`pos "${row.pos}" must be one of: ${PARTS_OF_SPEECH.join(', ')}`); continue }

    const gender = row.gender as Gender
    if (pos === 'noun' && !GENDERS.includes(gender)) at('Nouns need a gender: m, f or n')
    if (pos !== 'noun' && row.gender) at('gender is only used for nouns')

    const paradigm = (row.paradigm || DEFAULT_PARADIGM[pos]) as ParadigmName
    if (!(paradigm in PARADIGMS)) at(`paradigm "${row.paradigm}" is not defined; known: ${Object.keys(PARADIGMS).join(', ')}`)

    const chapter = row.chapter || undefined
    if (chapter && !chapters.some((known) => known.id === chapter)) at(`chapter "${row.chapter}" is not in chapters.csv`)
    const tags = row.tags ? row.tags.split(';').map((tag) => tag.trim()) : []
    for (const tag of tags) if (!TAG_PATTERN.test(tag)) at(`tag "${tag}" must be lowercase Latin letters, digits and single hyphens`)

    const word: Word = {
      id: row.id, greek: row.greek, english: row.english, englishNote: row.english_note, pos,
      ...(pos === 'noun' && GENDERS.includes(gender) ? { gender } : {}),
      paradigm: paradigm in PARADIGMS ? paradigm : DEFAULT_PARADIGM[pos],
      ...(chapter !== undefined ? { chapter } : {}),
      tags,
    }
    if (!wordsById.has(word.id)) wordsById.set(word.id, word)
    words.push(word)
  }

  const forms: Form[] = []
  const formsByWord = new Map<string, Map<string, { form: Form; line: number }>>()

  for (const row of readTable('forms', formsCsv, FORM_COLUMNS, issues)) {
    const at = (message: string) => issues.push({ file: 'forms', line: row.line, message })
    const word = wordsById.get(row.word_id)
    if (!word) { at(`word_id "${row.word_id}" is not in words.csv`); continue }

    const features: Record<string, string> = {}
    let validFeatures = true
    for (const feature of FEATURES) {
      const value = row[feature as Feature]
      if (!value) continue
      if (!FEATURE_VALUES[feature].includes(value)) { at(`${feature} "${value}" must be one of: ${FEATURE_VALUES[feature].join(', ')}`); validFeatures = false }
      features[feature] = value
    }
    if (!row.greek) at('greek is required')
    else checkGreek('forms', row.line, 'greek', row.greek, issues)
    const alt = row.alt ? row.alt.split(';').map((value) => value.trim()) : []
    for (const value of alt) checkGreek('forms', row.line, 'alt', value, issues)
    if (!row.english) at('english is required')
    else if (containsGreek(row.english)) at(`english "${row.english}" contains Greek letters`)
    if (word.gender && features.gender !== word.gender) at(`Noun forms must have gender ${word.gender}, the gender of "${word.greek}"`)
    if (!validFeatures) continue

    const form: Form = { wordId: row.word_id, greek: row.greek, alt, features: features as Features, english: row.english }
    const key = featureKey(form.features)
    const byKey = formsByWord.get(word.id) ?? new Map()
    formsByWord.set(word.id, byKey)
    if (byKey.has(key)) at(`Duplicate form ${key || '(invariable)'} for "${word.id}"; first on line ${byKey.get(key)!.line}`)
    else byKey.set(key, { form, line: row.line })
    forms.push(form)
  }

  // Completeness against each word's paradigm, and one English prompt per dictionary form.
  const englishPrompts = new Map<string, string>()
  for (const word of wordsById.values()) {
    const paradigm = PARADIGMS[word.paradigm]
    // A noun's forms carry its inherent gender, which the paradigm does not list.
    const withGender = (slot: Features): Features => word.gender ? { ...slot, gender: word.gender } : slot
    const expected = new Map(paradigm.slots.map((slot) => [featureKey(withGender(slot)), slot]))
    const actual = formsByWord.get(word.id) ?? new Map()
    const missing = [...expected.keys()].filter((key) => !actual.has(key))
    if (missing.length) issues.push({ file: 'forms', message: `"${word.id}" (${word.paradigm}) is missing ${missing.length} form(s): ${missing.map((key) => key || '(invariable)').join(', ')}` })
    for (const [key, { line }] of actual) {
      if (!expected.has(key)) issues.push({ file: 'forms', line, message: `"${word.id}" uses paradigm ${word.paradigm}, which has no form ${key || '(invariable)'}` })
    }
    const dictionary = actual.get(featureKey(withGender(paradigm.dictionary)))
    if (dictionary && dictionary.form.greek !== word.greek) {
      issues.push({ file: 'forms', line: dictionary.line, message: `Dictionary form "${dictionary.form.greek}" must equal the word's greek "${word.greek}"` })
    }
    // Two words that read the same in English cannot be told apart when asked for the Greek: give one an english_note.
    if (dictionary) {
      const prompt = word.englishNote ? `${dictionary.form.english} (${word.englishNote})` : dictionary.form.english
      const clash = englishPrompts.get(prompt.toLowerCase())
      if (clash) issues.push({ file: 'words', message: `"${word.id}" and "${clash}" both read "${prompt}" in English; add an english_note to tell them apart` })
      else englishPrompts.set(prompt.toLowerCase(), word.id)
    }
  }

  return { chapters, words, forms, issues }
}
