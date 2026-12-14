/**
 * The Form building activity (docs/exercise-types-plan.md, step 2, A2): the learner sees a word's dictionary form
 * and a grammar label, "ο φίλος · acc. pl.", and gives that form: τους φίλους. Nouns are answered with their
 * article; a verb's subject pronoun is optional (μιλήσαμε or εμείς μιλήσαμε). Pure: no React, DOM or storage.
 */
import { normalizeStrictAnswer } from './answerMatching'
import { definiteArticle, FEATURES, subjectPronoun } from './vocab/grammar'
import type { ChallengeLevel } from './localState'
import type { VocabularyEntry } from './vocabulary'

/** The answer shown for a form: a noun with its article ("τους φίλους"), anything else as it is spelled. */
export function formAnswer(entry: VocabularyEntry, greek: string = entry.greek): string {
  const article = entry.pos === 'noun' ? definiteArticle(entry.features) : undefined
  return article ? `${article} ${greek}` : greek
}

/**
 * Every answer marked correct for a form, the expected answer first. Nouns need their article (the vocative has
 * none). A verb may be given with or without its pronoun, and with any of αυτός/αυτή/αυτό in the 3rd person.
 * An adjective may be given with or without the article that fits it. Alternative spellings count the same way.
 */
export function acceptedFormAnswers(entry: VocabularyEntry): readonly string[] {
  const answers: string[] = []
  for (const greek of [entry.greek, ...entry.alt]) {
    answers.push(formAnswer(entry, greek))
    if (entry.pos === 'verb') {
      for (const pronoun of subjectPronoun(entry.features)?.split('/') ?? []) answers.push(`${pronoun} ${greek}`)
    }
    if (entry.pos === 'adjective') {
      const article = definiteArticle(entry.features)
      if (article) answers.push(`${article} ${greek}`)
    }
  }
  return [...new Set(answers)]
}

/** The dictionary form as the prompt shows it: with its article for nouns ("ο φίλος", "τα ρέστα"). */
export function dictionaryPrompt(entry: VocabularyEntry, wordForms: readonly VocabularyEntry[]): string {
  const dictionary = wordForms.find((form) => form.isDictionaryForm)
  return dictionary ? formAnswer(dictionary) : entry.wordGreek
}

/**
 * Typing compares every letter. Exact typing also counts accents; Typing forgives accents, the diaeresis and a
 * final ς typed as σ. Sound-alike vowels are never forgiven here, because the ending is what is being tested:
 * φίλη is not φίλοι. Capitals, punctuation and extra spaces never count.
 */
export function normalizeFormAnswer(answer: string, level: Exclude<ChallengeLevel, 'multiple-choice'>): string {
  const strict = normalizeStrictAnswer(answer)
  return level === 'strict-answer' ? strict : strict.normalize('NFD').replace(/\p{M}+/gu, '').normalize('NFC').replace(/ς/gu, 'σ')
}

/** True when a typed answer matches one of the accepted answers at this level. */
export function formAnswerMatches(submitted: string, accepted: readonly string[], level: Exclude<ChallengeLevel, 'multiple-choice'>): boolean {
  const typed = normalizeFormAnswer(submitted, level)
  return typed.length > 0 && accepted.some((answer) => normalizeFormAnswer(answer, level) === typed)
}

/**
 * True when a typed answer is the right noun form without its article (φίλους for τους φίλους), so feedback can
 * say that the article is part of the answer.
 */
export function missingArticle(submitted: string, entry: VocabularyEntry, level: Exclude<ChallengeLevel, 'multiple-choice'>): boolean {
  return entry.pos === 'noun' && definiteArticle(entry.features) !== undefined && formAnswerMatches(submitted, [entry.greek, ...entry.alt], level)
}

/** How many grammar features two forms of one word differ in; 1 is "the same form but plural". */
function distance(a: VocabularyEntry, b: VocabularyEntry): number {
  return FEATURES.filter((feature) => a.features[feature] !== b.features[feature]).length
}

/**
 * Wrong choices for a form: other forms of the same word, with their article for nouns, never one that is also
 * accepted for this prompt (γυναίκα is nom. and acc. sg.). Forms closest in grammar come first, so a choice
 * differs in the ending being tested rather than in everything. Each tier is shuffled by the caller.
 */
export function distractorTiers(entry: VocabularyEntry, wordForms: readonly VocabularyEntry[]): readonly (readonly string[])[] {
  const seen = new Set(acceptedFormAnswers(entry).map(normalizeStrictAnswer))
  const tiers: string[][] = [[], [], []]
  for (const form of [...wordForms].sort((a, b) => distance(entry, a) - distance(entry, b))) {
    const text = formAnswer(form)
    const key = normalizeStrictAnswer(text)
    if (seen.has(key)) continue
    seen.add(key)
    tiers[Math.min(distance(entry, form), 3) - 1].push(text)
  }
  return tiers
}

/** The number of different answers a word's forms have, with articles for nouns. */
const distinctAnswers = (wordForms: readonly VocabularyEntry[]) => new Set(wordForms.map((form) => normalizeStrictAnswer(formAnswer(form)))).size

/**
 * The forms a Form building session practises, out of the forms the Study choices select. The dictionary form is
 * left out, because the prompt shows it. A word needs at least two different answers to be built; with Choices
 * it needs three, so every prompt has two wrong choices.
 */
export function formsPool(eligible: readonly VocabularyEntry[], wordForms: (wordId: string) => readonly VocabularyEntry[], level: ChallengeLevel): readonly VocabularyEntry[] {
  const needed = level === 'multiple-choice' ? 3 : 2
  const enough = new Map<string, boolean>()
  return eligible.filter((entry) => {
    if (entry.isDictionaryForm) return false
    let ok = enough.get(entry.wordId)
    if (ok === undefined) {
      ok = distinctAnswers(wordForms(entry.wordId)) >= needed
      enough.set(entry.wordId, ok)
    }
    return ok
  })
}
