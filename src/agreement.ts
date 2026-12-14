/**
 * The Agreement activity (docs/exercise-types-plan.md, step 4, A6): the learner sees an adjective, a noun and a case
 * and number, "καλός + η γυναίκα · acc. sg.", and builds the phrase: την καλή γυναίκα. Any adjective goes with any
 * noun (decision 4), so odd but grammatical phrases are fine. Typing checks every letter, as Form building does.
 * Pure: no React, DOM or storage.
 */
import { normalizeStrictAnswer } from './answerMatching'
import { dictionaryPrompt, formAnswerMatches } from './formBuilding'
import type { ChallengeLevel } from './localState'
import { definiteArticle, FEATURES, type Features } from './vocab/grammar'
import { formLabel } from './vocab/hints'
import type { VocabularyEntry } from './vocabulary'

const ONE_WORD = /^\p{Ll}\p{L}*$/u

/** An adjective or noun form a phrase can use: one lower-case word with a gender, case and number, not a vocative. */
function usable(entry: VocabularyEntry, pos: 'adjective' | 'noun'): boolean {
  return entry.pos === pos && ONE_WORD.test(entry.greek) && definiteArticle(entry.features) !== undefined
}

const slot = (features: Features) => `${features.gender}|${features.case}|${features.number}`

/** The nouns a prompt for an adjective form can use: forms with its gender, case and number. */
export type AgreementNouns = (adjective: VocabularyEntry) => readonly VocabularyEntry[]

/**
 * Nouns from the chosen chapters (every chapter when none is chosen), falling back to the whole vocabulary when those
 * chapters have no noun with the adjective's gender, case and number. Proper names and nouns of more than one word
 * are left out.
 */
export function agreementNouns(entries: readonly VocabularyEntry[], chapters: readonly string[]): AgreementNouns {
  const chosen = new Set(chapters)
  const inChapters = new Map<string, VocabularyEntry[]>()
  const everywhere = new Map<string, VocabularyEntry[]>()
  for (const entry of entries) {
    if (!usable(entry, 'noun')) continue
    const key = slot(entry.features)
    everywhere.set(key, [...everywhere.get(key) ?? [], entry])
    if (chosen.size === 0 || chosen.has(entry.chapter)) inChapters.set(key, [...inChapters.get(key) ?? [], entry])
  }
  return (adjective) => {
    const key = slot(adjective.features)
    return inChapters.get(key) ?? everywhere.get(key) ?? []
  }
}

/** The phrase for an adjective form and a noun form: article, adjective, noun. */
export function phrase(adjective: VocabularyEntry, noun: VocabularyEntry, adjectiveGreek = adjective.greek, nounGreek = noun.greek): string {
  return `${definiteArticle(noun.features)} ${adjectiveGreek} ${nounGreek}`
}

/** Every phrase marked correct, the expected one first: alternative spellings of either word count. */
export function acceptedPhrases(adjective: VocabularyEntry, noun: VocabularyEntry): readonly string[] {
  return [...new Set([adjective.greek, ...adjective.alt].flatMap((a) => [noun.greek, ...noun.alt].map((n) => phrase(adjective, noun, a, n))))]
}

/** What the prompt shows: the adjective's dictionary form and the noun's, with its article: "καλός + η γυναίκα". */
export function agreementPromptText(adjectiveForms: readonly VocabularyEntry[], noun: VocabularyEntry, nounForms: readonly VocabularyEntry[]): string {
  const dictionary = adjectiveForms.find((form) => form.isDictionaryForm)
  return `${dictionary?.greek ?? adjectiveForms[0]?.wordGreek ?? ''} + ${dictionaryPrompt(noun, nounForms)}`
}

/** The case and number to build, "acc. sg.": the noun shows the gender. */
export const agreementLabel = (noun: VocabularyEntry) => formLabel(noun.features, 'noun')

function distance(a: VocabularyEntry, b: VocabularyEntry): number {
  return FEATURES.filter((feature) => a.features[feature] !== b.features[feature]).length
}

/**
 * Wrong choices: the right article and noun with another form of the adjective (την καλό γυναίκα), never one spelled
 * like a right answer (καλή is nom. and acc. sg.) and never a vocative. Forms closest in grammar come first. Each tier is shuffled by the
 * caller.
 */
export function agreementDistractorTiers(adjective: VocabularyEntry, noun: VocabularyEntry, adjectiveForms: readonly VocabularyEntry[]): readonly (readonly string[])[] {
  const seen = new Set(acceptedPhrases(adjective, noun).map(normalizeStrictAnswer))
  const tiers: string[][] = [[], [], []]
  for (const form of [...adjectiveForms].sort((a, b) => distance(adjective, a) - distance(adjective, b))) {
    const text = phrase(adjective, noun, form.greek)
    const key = normalizeStrictAnswer(text)
    // A vocative never takes the article, and is never asked here, so it would make an odd choice (ο λίγε κιμάς).
    if (seen.has(key) || distance(adjective, form) === 0 || form.features.case === 'voc') continue
    seen.add(key)
    tiers[Math.min(distance(adjective, form), 3) - 1].push(text)
  }
  return tiers
}

/**
 * True when a typed answer is the right adjective and noun without the article (καλή γυναίκα), so feedback can say
 * that the article is part of the answer.
 */
export function missingPhraseArticle(submitted: string, accepted: readonly string[], level: Exclude<ChallengeLevel, 'multiple-choice'>): boolean {
  return formAnswerMatches(submitted, accepted.map((answer) => answer.split(' ').slice(1).join(' ')), level)
}

/**
 * The forms an Agreement session practises, out of the forms the Study choices select: adjective forms of one word
 * with a gender, case and number, other than the vocative (which takes no article), that have a noun to go with.
 * With Choices the adjective needs two forms spelled unlike the answer, so every prompt has two wrong choices.
 */
export function agreementPool(
  eligible: readonly VocabularyEntry[],
  nouns: AgreementNouns,
  wordForms: (wordId: string) => readonly VocabularyEntry[],
  level: ChallengeLevel,
): readonly VocabularyEntry[] {
  return eligible.filter((entry) => {
    if (!usable(entry, 'adjective')) return false
    const [noun] = nouns(entry)
    if (!noun) return false
    return level !== 'multiple-choice' || agreementDistractorTiers(entry, noun, wordForms(entry.wordId)).flat().length >= 2
  })
}
