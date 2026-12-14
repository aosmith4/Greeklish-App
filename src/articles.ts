/**
 * The Articles and pronouns activity (docs/exercise-types-plan.md, step 1): a noun form is shown without its
 * article and the learner taps the article; a verb form is shown without its pronoun and the learner taps
 * the subject pronoun. Pure: no React, DOM or storage.
 */
import { definiteArticle, subjectPronoun } from './vocab/grammar'
import { formLabel } from './vocab/hints'
import type { VocabularyEntry } from './vocabulary'

export interface AnswerButton {
  /** What is recorded and compared: the article, or the pronoun as `subjectPronoun` spells it. */
  readonly value: string
  /** What the button shows, e.g. "αυτός/ή/ό". */
  readonly label: string
}

/** One row of buttons. The label names the row for screen readers and above the buttons. */
export interface AnswerButtonRow {
  readonly label: string
  readonly buttons: readonly AnswerButton[]
}

/** One correct answer for the shown spelling and the forms it stands for: "την γυναίκα", acc. sg. */
export interface Reading {
  readonly answer: string
  /** The answer and the form together, e.g. "την γυναίκα" or "εμείς μιλήσαμε". */
  readonly phrase: string
  readonly label: string
}

const plain = (value: string): AnswerButton => ({ value, label: value })

/** Dictionary forms of nouns: the gender, ο η το; plural-only nouns add οι and τα. */
const GENDER_ROW: AnswerButtonRow = { label: 'Articles', buttons: ['ο', 'η', 'το'].map(plain) }
const NOMINATIVE_ROWS: readonly AnswerButtonRow[] = [
  { label: 'Singular', buttons: ['ο', 'η', 'το'].map(plain) },
  { label: 'Plural', buttons: ['οι', 'τα'].map(plain) },
]
/** Every article, by number, then case order within each row: nominative, accusative, genitive. */
const FULL_ROWS: readonly AnswerButtonRow[] = [
  { label: 'Singular', buttons: ['ο', 'η', 'το', 'τον', 'την', 'του', 'της'].map(plain) },
  { label: 'Plural', buttons: ['οι', 'τα', 'τους', 'τις', 'των'].map(plain) },
]
const PRONOUN_ROWS: readonly AnswerButtonRow[] = [
  { label: 'Singular', buttons: [plain('εγώ'), plain('εσύ'), { value: 'αυτός/αυτή/αυτό', label: 'αυτός/ή/ό' }] },
  { label: 'Plural', buttons: [plain('εμείς'), plain('εσείς'), { value: 'αυτοί/αυτές/αυτά', label: 'αυτοί/ές/ά' }] },
]

/** The article or pronoun this exact form takes, or undefined when it takes neither (vocative, other words). */
export function partnerOf(entry: VocabularyEntry): string | undefined {
  if (entry.pos === 'noun') return definiteArticle(entry.features)
  if (entry.pos === 'verb') return subjectPronoun(entry.features)
  return undefined
}

const spellings = (entry: VocabularyEntry) => [entry.greek, ...entry.alt].map((text) => text.toLocaleLowerCase('el'))
const spelledAlike = (a: VocabularyEntry, b: VocabularyEntry) => {
  const own = new Set(spellings(a))
  return spellings(b).some((text) => own.has(text))
}

/**
 * The forms an Articles session practises, from the forms the Study choices select. Nouns: every form that takes
 * an article (not the vocative). Verbs: only when the chosen verb forms need more than one pronoun, so the
 * Dictionary preset (always εγώ) leaves verbs out. Forms of one word spelled alike would look the same on
 * screen and accept the same answers, so only the first is kept: γυναίκα once, for nom. and acc. sg.
 */
export function articlesPool(eligible: readonly VocabularyEntry[]): readonly VocabularyEntry[] {
  const verbPronouns = new Set(eligible.filter((entry) => entry.pos === 'verb').map(partnerOf).filter(Boolean))
  const kept: VocabularyEntry[] = []
  const seen = new Map<string, VocabularyEntry[]>()
  for (const entry of eligible) {
    if (!partnerOf(entry) || (entry.pos === 'verb' && verbPronouns.size < 2)) continue
    const sameWord = seen.get(entry.wordId) ?? []
    if (sameWord.some((other) => spelledAlike(other, entry))) continue
    seen.set(entry.wordId, [...sameWord, entry])
    kept.push(entry)
  }
  return kept
}

/**
 * The buttons for a prompt. They depend only on the session's forms, not on the prompt, so they stay in the
 * same place for a whole review and their number never gives the answer away: three articles when every noun
 * is a singular nominative (the Dictionary preset), five when plural-only nouns join them, otherwise all twelve.
 */
export function answerRowsFor(entry: VocabularyEntry, pool: readonly VocabularyEntry[]): readonly AnswerButtonRow[] {
  if (entry.pos === 'verb') return PRONOUN_ROWS
  const nouns = pool.filter((other) => other.pos === 'noun')
  if (!nouns.every((noun) => noun.features.case === 'nom')) return FULL_ROWS
  return nouns.some((noun) => noun.features.number === 'pl') ? NOMINATIVE_ROWS : [GENDER_ROW]
}

/**
 * Every reading of the shown spelling, from all forms of the word in the vocabulary (not only the chosen ones),
 * the shown form first. The prompt has no grammar hint, so any article that fits the spelling is right:
 * γυναίκα is nom. or acc. sg., so η and την are both correct. Only the word's own gender counts.
 */
export function readingsFor(entry: VocabularyEntry, wordForms: readonly VocabularyEntry[]): readonly Reading[] {
  const forms = [entry, ...wordForms.filter((other) => other.id !== entry.id && other.wordId === entry.wordId && spelledAlike(entry, other))]
  // One reading per answer, naming every form it stands for: "το σέρφινγκ, nom. sg. or acc. sg.".
  const labels = new Map<string, string[]>()
  for (const form of forms) {
    const answer = partnerOf(form)
    if (!answer) continue
    const label = formLabel(form.features, form.pos)
    const known = labels.get(answer)
    if (!known) labels.set(answer, [label])
    else if (!known.includes(label)) known.push(label)
  }
  return [...labels].map(([answer, forAnswer]) => ({ answer, phrase: `${answer} ${entry.greek}`, label: forAnswer.join(' or ') }))
}

/** A lookup of every form of each word, for `readingsFor`. Build it once per vocabulary. */
export function wordFormsLookup(entries: readonly VocabularyEntry[]): (wordId: string) => readonly VocabularyEntry[] {
  const byWord = new Map<string, VocabularyEntry[]>()
  for (const entry of entries) {
    const forms = byWord.get(entry.wordId)
    if (forms) forms.push(entry)
    else byWord.set(entry.wordId, [entry])
  }
  return (wordId) => byWord.get(wordId) ?? []
}
