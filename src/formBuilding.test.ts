import { describe, expect, test } from 'vitest'
import { wordFormsLookup } from './articles'
import { acceptedFormAnswers, dictionaryPrompt, distractorTiers, formAnswer, formAnswerMatches, formsPool, missingArticle } from './formBuilding'
import { createFormsPrompt, createReviewSession, hydrateReviewSession, type ReviewSessionOptions } from './reviewEngine'
import { testEntry } from './test/vocabFixture'
import type { Case, Features, Gender, GrammaticalNumber, PartOfSpeech, Person, Tense } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

const formOf = (wordId: string, greek: string, features: Features, pos: PartOfSpeech, dictionary: boolean, english = wordId, alt: string[] = []): VocabularyEntry =>
  testEntry(`${wordId}:${Object.values(features).join('.')}`, { wordId, greek, alt, features, pos, isDictionaryForm: dictionary, english, wordEnglish: wordId, wordGreek: '' })

const noun = (wordId: string, gender: Gender, forms: readonly [Case, GrammaticalNumber, string][]) =>
  forms.map(([grammaticalCase, number, greek], index) => formOf(wordId, greek, { case: grammaticalCase, number, gender }, 'noun', index === 0))

const verb = (wordId: string, forms: readonly [Tense, Person, GrammaticalNumber, string][]) =>
  forms.map(([tense, person, number, greek], index) => formOf(wordId, greek, { tense, voice: 'active', mood: 'ind', person, number }, 'verb', index === 0))

const filos = noun('filos', 'm', [
  ['nom', 'sg', 'φίλος'], ['acc', 'sg', 'φίλο'], ['gen', 'sg', 'φίλου'], ['voc', 'sg', 'φίλε'],
  ['nom', 'pl', 'φίλοι'], ['acc', 'pl', 'φίλους'], ['gen', 'pl', 'φίλων'], ['voc', 'pl', 'φίλοι'],
])
const gynaika = noun('gynaika', 'f', [
  ['nom', 'sg', 'γυναίκα'], ['acc', 'sg', 'γυναίκα'], ['gen', 'sg', 'γυναίκας'], ['voc', 'sg', 'γυναίκα'],
  ['nom', 'pl', 'γυναίκες'], ['acc', 'pl', 'γυναίκες'], ['gen', 'pl', 'γυναικών'], ['voc', 'pl', 'γυναίκες'],
])
const resta = noun('resta', 'n', [['nom', 'pl', 'ρέστα'], ['acc', 'pl', 'ρέστα'], ['gen', 'pl', 'ρέστων'], ['voc', 'pl', 'ρέστα']])
const milao = verb('milao', [
  ['present', '1', 'sg', 'μιλάω'], ['present', '2', 'sg', 'μιλάς'], ['present', '3', 'sg', 'μιλάει'],
  ['present', '1', 'pl', 'μιλάμε'], ['present', '2', 'pl', 'μιλάτε'], ['present', '3', 'pl', 'μιλάνε'],
  ['past', '1', 'pl', 'μιλήσαμε'], ['past', '3', 'sg', 'μίλησε'],
])
const kalos = [
  formOf('kalos', 'καλός', { case: 'nom', number: 'sg', gender: 'm' }, 'adjective', true),
  formOf('kalos', 'καλή', { case: 'nom', number: 'sg', gender: 'f' }, 'adjective', false),
  formOf('kalos', 'καλές', { case: 'nom', number: 'pl', gender: 'f' }, 'adjective', false),
  formOf('kalos', 'καλές', { case: 'acc', number: 'pl', gender: 'f' }, 'adjective', false),
  formOf('kalos', 'καλών', { case: 'gen', number: 'pl', gender: 'f' }, 'adjective', false),
]
/** Two different answers only: enough to type, too few for three choices. */
const xiliades = [
  formOf('xiliades', 'χιλιάδες', { case: 'nom', number: 'pl', gender: 'f' }, 'number', true),
  formOf('xiliades', 'χιλιάδες', { case: 'acc', number: 'pl', gender: 'f' }, 'number', false),
  formOf('xiliades', 'χιλιάδων', { case: 'gen', number: 'pl', gender: 'f' }, 'number', false),
]
const adverb = testEntry('poly', { pos: 'adverb' })
const all = [...filos, ...gynaika, ...resta, ...milao, ...kalos, ...xiliades, adverb]
const forms = wordFormsLookup(all)
const byId = (id: string) => all.find(entry => entry.id === id)!

describe('answers', () => {
  test('a noun is answered with its article; the vocative has none', () => {
    expect(formAnswer(filos[5])).toBe('τους φίλους')
    expect(acceptedFormAnswers(filos[5])).toEqual(['τους φίλους'])
    expect(acceptedFormAnswers(filos[3])).toEqual(['φίλε'])
  })

  test('a verb’s pronoun is optional, and any 3rd-person pronoun counts', () => {
    expect(acceptedFormAnswers(milao[6])).toEqual(['μιλήσαμε', 'εμείς μιλήσαμε'])
    expect(acceptedFormAnswers(milao[7])).toEqual(['μίλησε', 'αυτός μίλησε', 'αυτή μίλησε', 'αυτό μίλησε'])
  })

  test('an adjective may be given with the article that fits it; alternative spellings count', () => {
    expect(acceptedFormAnswers(kalos[3])).toEqual(['καλές', 'τις καλές'])
    const withAlt = formOf('pou', 'φίλους', { case: 'acc', number: 'pl', gender: 'm' }, 'noun', false, 'friends', ['φιλους'])
    expect(acceptedFormAnswers(withAlt)).toEqual(['τους φίλους', 'τους φιλους'])
  })

  test('the prompt shows the dictionary form, with its article for nouns', () => {
    expect(dictionaryPrompt(filos[5], forms('filos'))).toBe('ο φίλος')
    expect(dictionaryPrompt(resta[2], forms('resta'))).toBe('τα ρέστα')
    expect(dictionaryPrompt(milao[6], forms('milao'))).toBe('μιλάω')
  })
})

describe('typing', () => {
  const accepted = acceptedFormAnswers(filos[5])

  test('Typing checks every letter but forgives accents, capitals, a final σ and punctuation', () => {
    expect(formAnswerMatches('τους φιλους', accepted, 'loose-answer')).toBe(true)
    expect(formAnswerMatches('Τους  φίλουσ.', accepted, 'loose-answer')).toBe(true)
    // Sound-alike vowels are the ending being tested, so they are not forgiven.
    expect(formAnswerMatches('τους φίλυς', accepted, 'loose-answer')).toBe(false)
    expect(formAnswerMatches('τους φίλοι', accepted, 'loose-answer')).toBe(false)
    expect(formAnswerMatches('', accepted, 'loose-answer')).toBe(false)
  })

  test('Exact typing also counts accents', () => {
    expect(formAnswerMatches('τους φίλους', accepted, 'strict-answer')).toBe(true)
    expect(formAnswerMatches('τους φιλους', accepted, 'strict-answer')).toBe(false)
  })

  test('a noun without its article is wrong, and feedback can say why', () => {
    expect(formAnswerMatches('φίλους', accepted, 'loose-answer')).toBe(false)
    expect(missingArticle('φιλους', filos[5], 'loose-answer')).toBe(true)
    expect(missingArticle('φίλοι', filos[5], 'loose-answer')).toBe(false)
    expect(missingArticle('μιλήσαμε', milao[6], 'loose-answer')).toBe(false)
  })
})

describe('choices', () => {
  test('wrong choices are other forms of the word, closest in grammar first, never an accepted answer', () => {
    const [closest, next] = distractorTiers(filos[5], forms('filos'))
    // acc. pl.: one feature away are acc. sg., nom. pl. (and the vocative plural, spelled like it), gen. pl.
    expect(closest).toEqual(['τον φίλο', 'οι φίλοι', 'των φίλων', 'φίλοι'])
    expect(next).toEqual(['ο φίλος', 'του φίλου', 'φίλε'])
  })

  test('a form spelled like the answer is never a wrong choice', () => {
    const tiers = distractorTiers(gynaika[1], forms('gynaika')).flat()
    expect(tiers).not.toContain('την γυναίκα')
    expect(distractorTiers(kalos[3], forms('kalos')).flat()).not.toContain('καλές')
  })
})

describe('pool', () => {
  test('leaves out dictionary forms and words with one form', () => {
    const pool = formsPool(all, forms, 'loose-answer')
    expect(pool.some(entry => entry.isDictionaryForm)).toBe(false)
    expect(pool).not.toContain(adverb)
    expect(pool).toContain(xiliades[2])
    expect(formsPool(all.filter(entry => entry.isDictionaryForm), forms, 'loose-answer')).toEqual([])
  })

  test('with Choices, leaves out words with fewer than three different answers', () => {
    const pool = formsPool(all, forms, 'multiple-choice')
    expect(pool).not.toContain(xiliades[2])
    expect(pool).toContain(filos[5])
  })
})

describe('engine', () => {
  const options = (overrides: Partial<ReviewSessionOptions> = {}): ReviewSessionOptions => ({
    eligibleEntries: formsPool(all, forms, 'multiple-choice'), challengeLevel: 'multiple-choice', promptDirectionPreference: 'english-to-greek',
    activity: 'forms', wordForms: forms, random: () => 0.3, ...overrides,
  })

  test('a prompt shows the dictionary form and always shows the grammar label', () => {
    const prompt = createFormsPrompt(filos[5], options({ challengeLevel: 'loose-answer' }))
    expect(prompt).toMatchObject({
      activity: 'forms', promptText: 'ο φίλος', hint: 'acc. pl.', hintRequired: true, expectedAnswer: 'τους φίλους',
      requiredAnswerLanguage: 'Greek', direction: 'english-to-greek', challengeLevel: 'loose-answer', alsoAccepted: [],
    })
    expect(prompt.multipleChoice).toBeUndefined()
  })

  test('Choices are the answer and two of the closest forms', () => {
    const prompt = createFormsPrompt(filos[5], options())
    expect(prompt.multipleChoice?.status).toBe('available')
    if (prompt.multipleChoice?.status !== 'available') return
    expect(prompt.multipleChoice.choices.filter(choice => choice.isCorrect).map(choice => choice.text)).toEqual(['τους φίλους'])
    for (const choice of prompt.multipleChoice.choices.filter(item => !item.isCorrect)) {
      expect(['τον φίλο', 'οι φίλοι', 'των φίλων', 'φίλοι']).toContain(choice.text)
    }
  })

  test('a session restores its prompt and choices exactly, and rejects altered choices', () => {
    const session = createReviewSession(options())
    const first = session.nextPrompt()
    if (first.status !== 'ready') throw new Error('no prompt')
    const snapshot = JSON.parse(JSON.stringify(session.snapshot()))
    expect(snapshot.activity).toBe('forms')
    const restored = hydrateReviewSession(options(), snapshot)
    expect(restored?.currentPrompt).toEqual(first.prompt)
    // Another level, or a choice that is not a form of the word, is rejected.
    expect(hydrateReviewSession(options({ challengeLevel: 'loose-answer' }), snapshot)).toBeUndefined()
    const tampered = structuredClone(snapshot)
    const wrong = tampered.currentPrompt.multipleChoice.choices.find((choice: { isCorrect: boolean }) => !choice.isCorrect)
    wrong.text = 'κάτι άλλο'
    expect(hydrateReviewSession(options(), tampered)).toBeUndefined()
    expect(hydrateReviewSession(options({ activity: 'recall' }), snapshot)).toBeUndefined()
  })

  test('a typed session restores without choices', () => {
    const session = createReviewSession(options({ challengeLevel: 'strict-answer' }))
    const first = session.nextPrompt()
    if (first.status !== 'ready') throw new Error('no prompt')
    const restored = hydrateReviewSession(options({ challengeLevel: 'strict-answer' }), JSON.parse(JSON.stringify(session.snapshot())))
    expect(restored?.currentPrompt).toEqual(first.prompt)
    expect(byId(first.prompt.entry.id).isDictionaryForm).toBe(false)
  })
})
