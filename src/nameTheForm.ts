/**
 * The Name the form activity (docs/exercise-types-plan.md, step 2, A3), the reverse of Form building: the learner
 * sees a form, μιλήσαμε, and picks its grammar, one value in each group (tense, then person). Where a spelling fits
 * more than one form of the word (καλές is fem. nom. and acc. pl.), any of them is right. Pure: no React, DOM or storage.
 */
import { formLabel } from './vocab/hints'
import type { VocabularyEntry } from './vocabulary'

/** A grammar group the learner picks from. Verbs pick person and number together ("1st pl."), as one group. */
export type GrammarGroup = 'tense' | 'person' | 'gender' | 'case' | 'number' | 'emphasis'

/** Verbs, then everything else, in the order the groups are shown. */
const VERB_GROUPS: readonly GrammarGroup[] = ['tense', 'person']
const OTHER_GROUPS: readonly GrammarGroup[] = ['gender', 'case', 'number', 'emphasis']
/** The order of values within a group, so buttons always stand in the same place. */
const VALUE_ORDER: { readonly [G in GrammarGroup]: readonly string[] } = {
  tense: ['present', 'past', 'future'],
  person: ['1sg', '2sg', '3sg', '1pl', '2pl', '3pl'],
  gender: ['m', 'f', 'n'],
  case: ['nom', 'acc', 'gen', 'voc'],
  number: ['sg', 'pl'],
  emphasis: ['strong', 'weak'],
}

export interface GroupChoice {
  readonly group: GrammarGroup
  /** The values on offer, in grammar order: every value this word's forms have. */
  readonly values: readonly string[]
}

const isVerb = (entry: VocabularyEntry) => entry.features.tense !== undefined

/** A form's value in a group, or undefined when the group does not apply to it (εγώ has no strong or weak form). */
export function groupValue(entry: VocabularyEntry, group: GrammarGroup): string | undefined {
  const { features } = entry
  if (group === 'person') return features.person && features.number ? `${features.person}${features.number}` : undefined
  return features[group]
}

/**
 * The groups to pick for a word: those whose value differs between its forms, with the values they take. A noun's
 * gender is the same in every form, so nouns pick case and number; ρέστα has no singular, so it picks case only.
 */
export function groupsFor(wordForms: readonly VocabularyEntry[]): readonly GroupChoice[] {
  if (wordForms.length === 0) return []
  const groups = isVerb(wordForms[0]) ? VERB_GROUPS : OTHER_GROUPS
  return groups.flatMap((group) => {
    const present = new Set(wordForms.map((form) => groupValue(form, group)).filter((value): value is string => value !== undefined))
    return present.size > 1 ? [{ group, values: VALUE_ORDER[group].filter((value) => present.has(value)) }] : []
  })
}

/** An answer as stored and compared: one value per group, in group order, joined by spaces ("past 1pl"). */
export function answerOf(entry: VocabularyEntry, groups: readonly GroupChoice[]): string | undefined {
  const values = groups.map(({ group }) => groupValue(entry, group))
  return values.every((value) => value !== undefined) ? values.join(' ') : undefined
}

const spellings = (entry: VocabularyEntry) => [entry.greek, ...entry.alt].map((text) => text.toLocaleLowerCase('el'))
const spelledAlike = (a: VocabularyEntry, b: VocabularyEntry) => {
  const own = new Set(spellings(a))
  return spellings(b).some((text) => own.has(text))
}

/** One right answer for the shown spelling and the label that names it: "fem. acc. pl." */
export interface NamedReading {
  readonly answer: string
  readonly label: string
}

/**
 * Every right answer for the shown form: the grammar of each form of the word spelled like it, the shown form
 * first. Forms that lack a value in one of the groups (the nominative εγώ, which is neither strong nor weak)
 * cannot be named and are left out.
 */
export function namedReadings(entry: VocabularyEntry, wordForms: readonly VocabularyEntry[]): readonly NamedReading[] {
  const groups = groupsFor(wordForms)
  const readings: NamedReading[] = []
  for (const form of [entry, ...wordForms.filter((other) => other.id !== entry.id && spelledAlike(entry, other))]) {
    const answer = answerOf(form, groups)
    if (answer !== undefined && !readings.some((reading) => reading.answer === answer)) readings.push({ answer, label: formLabel(form.features, form.pos) })
  }
  return readings
}

/**
 * The forms a Name the form session practises, out of the forms the Study choices select. A form is kept when its
 * word has more than one form and it has a value in every group; dictionary forms are left out (the book's
 * headword is always nom. sg. or present 1st sg.). Forms of one word spelled alike would show the same prompt and
 * accept the same answers, so only the first is kept: γυναίκα once, for acc. and voc. sg.
 */
export function namePool(eligible: readonly VocabularyEntry[], wordForms: (wordId: string) => readonly VocabularyEntry[]): readonly VocabularyEntry[] {
  const groupsByWord = new Map<string, readonly GroupChoice[]>()
  const kept: VocabularyEntry[] = []
  const seen = new Map<string, VocabularyEntry[]>()
  for (const entry of eligible) {
    if (entry.isDictionaryForm) continue
    let groups = groupsByWord.get(entry.wordId)
    if (!groups) {
      groups = groupsFor(wordForms(entry.wordId))
      groupsByWord.set(entry.wordId, groups)
    }
    if (groups.length === 0 || answerOf(entry, groups) === undefined) continue
    const sameWord = seen.get(entry.wordId) ?? []
    if (sameWord.some((other) => spelledAlike(other, entry))) continue
    seen.set(entry.wordId, [...sameWord, entry])
    kept.push(entry)
  }
  return kept
}
