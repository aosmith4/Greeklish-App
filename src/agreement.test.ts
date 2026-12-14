import { describe, expect, test } from 'vitest'
import { activityEntries } from './activeReview'
import { acceptedPhrases, agreementDistractorTiers, agreementNouns, agreementPool, missingPhraseArticle } from './agreement'
import { wordFormsLookup } from './articles'
import { formAnswerMatches } from './formBuilding'
import { createAgreementPrompt, createReviewSession, hydrateReviewSession, type ReviewSessionOptions } from './reviewEngine'
import { testEntry } from './test/vocabFixture'
import type { Case, Gender, GrammaticalNumber, PartOfSpeech } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

type Slot = readonly [Case, GrammaticalNumber, string]
const formsOf = (wordId: string, pos: PartOfSpeech, gender: Gender, slots: readonly Slot[], chapter = '1', english = wordId) =>
  slots.map(([grammaticalCase, number, greek], index): VocabularyEntry => testEntry(`${wordId}:${grammaticalCase}.${number}.${gender}`, {
    wordId, greek, pos, chapter, features: { case: grammaticalCase, number, gender }, isDictionaryForm: index === 0 && gender === 'm' || (pos === 'noun' && index === 0),
    english, wordEnglish: english, wordGreek: slots[0][2],
  }))

/** καλός: every gender, singular and plural, nominative, accusative and genitive, plus two vocatives. */
const kalos = [
  ...formsOf('kalos', 'adjective', 'm', [['nom', 'sg', 'καλός'], ['acc', 'sg', 'καλό'], ['gen', 'sg', 'καλού'], ['voc', 'sg', 'καλέ'], ['nom', 'pl', 'καλοί'], ['acc', 'pl', 'καλούς'], ['gen', 'pl', 'καλών']], '1', 'good'),
  ...formsOf('kalos', 'adjective', 'f', [['nom', 'sg', 'καλή'], ['acc', 'sg', 'καλή'], ['gen', 'sg', 'καλής'], ['nom', 'pl', 'καλές'], ['acc', 'pl', 'καλές'], ['gen', 'pl', 'καλών']], '1', 'good'),
  ...formsOf('kalos', 'adjective', 'n', [['nom', 'sg', 'καλό'], ['acc', 'sg', 'καλό'], ['gen', 'sg', 'καλού'], ['nom', 'pl', 'καλά'], ['acc', 'pl', 'καλά'], ['gen', 'pl', 'καλών']], '1', 'good'),
]
const gynaika = formsOf('gynaika', 'noun', 'f', [['nom', 'sg', 'γυναίκα'], ['acc', 'sg', 'γυναίκα'], ['gen', 'sg', 'γυναίκας'], ['voc', 'sg', 'γυναίκα'], ['nom', 'pl', 'γυναίκες'], ['acc', 'pl', 'γυναίκες'], ['gen', 'pl', 'γυναικών']], '2', 'woman')
const mitera = formsOf('mitera', 'noun', 'f', [['nom', 'sg', 'μητέρα'], ['acc', 'sg', 'μητέρα'], ['gen', 'sg', 'μητέρας']], '1', 'mother')
const filos = formsOf('filos', 'noun', 'm', [['nom', 'sg', 'φίλος'], ['acc', 'sg', 'φίλο'], ['acc', 'pl', 'φίλους']], '2', 'friend')
const athina = formsOf('athina', 'noun', 'f', [['nom', 'sg', 'Αθήνα'], ['acc', 'sg', 'Αθήνα']], '1', 'Athens')
const mple = testEntry('mple', { greek: 'μπλε', pos: 'adjective', features: {}, english: 'blue' })
const all = [...kalos, ...gynaika, ...mitera, ...filos, ...athina, mple]
const forms = wordFormsLookup(all)
const byId = (id: string) => all.find(entry => entry.id === id)!

describe('nouns for an adjective form', () => {
  test('nouns of the chosen chapters with its gender, case and number; proper names are left out', () => {
    const nouns = agreementNouns(all, ['1'])
    expect(nouns(byId('kalos:acc.sg.f')).map(noun => noun.id)).toEqual(['mitera:acc.sg.f'])
  })

  test('with no such noun in the chosen chapters, or no chapter chosen, the whole vocabulary', () => {
    expect(agreementNouns(all, ['1'])(byId('kalos:acc.pl.f')).map(noun => noun.id)).toEqual(['gynaika:acc.pl.f'])
    expect(agreementNouns(all, [])(byId('kalos:acc.sg.f')).map(noun => noun.id)).toEqual(['gynaika:acc.sg.f', 'mitera:acc.sg.f'])
  })
})

describe('phrases', () => {
  const adjective = byId('kalos:acc.sg.f')
  const noun = byId('gynaika:acc.sg.f')

  test('article, adjective, noun; alternative spellings of either word count', () => {
    expect(acceptedPhrases(adjective, noun)).toEqual(['την καλή γυναίκα'])
    expect(acceptedPhrases({ ...adjective, alt: ['καλί'] }, { ...noun, alt: ['γυναίκαν'] })).toEqual(['την καλή γυναίκα', 'την καλή γυναίκαν', 'την καλί γυναίκα', 'την καλί γυναίκαν'])
  })

  test('typing checks every letter and forgives accents; a phrase without its article is noticed', () => {
    const accepted = acceptedPhrases(adjective, noun)
    expect(formAnswerMatches('την καλη γυναικα', accepted, 'loose-answer')).toBe(true)
    expect(formAnswerMatches('την καλι γυναικα', accepted, 'loose-answer')).toBe(false)
    expect(formAnswerMatches('την καλη γυναικα', accepted, 'strict-answer')).toBe(false)
    expect(missingPhraseArticle('καλή γυναίκα', accepted, 'loose-answer')).toBe(true)
    expect(missingPhraseArticle('την καλή γυναίκα', accepted, 'loose-answer')).toBe(false)
  })

  test('wrong choices change the adjective: closest grammar first, never spelled like the answer, never a vocative', () => {
    const tiers = agreementDistractorTiers(adjective, noun, forms('kalos'))
    // καλή is also nom. sg., so it is never a wrong choice; καλέ is a vocative.
    expect(tiers[0]).toEqual(['την καλό γυναίκα', 'την καλής γυναίκα', 'την καλές γυναίκα'])
    expect(tiers.flat()).not.toContain('την καλή γυναίκα')
    expect(tiers.flat()).not.toContain('την καλέ γυναίκα')
  })
})

describe('the Agreement pool', () => {
  test('adjective forms other than vocatives and invariable adjectives, that have a noun', () => {
    const pool = agreementPool(all, agreementNouns(all, []), forms, 'loose-answer')
    expect(pool).not.toContain(byId('kalos:voc.sg.m'))
    expect(pool).not.toContain(mple)
    // No neuter noun at all, so the neuter forms have no phrase.
    expect(pool.some(entry => entry.features.gender === 'n')).toBe(false)
    expect(pool.map(entry => entry.id)).toContain('kalos:nom.sg.m')
    expect(activityEntries(all, { activity: 'agreement', challengeLevel: 'loose-answer', selectedChapters: [] }, forms)).toEqual(pool)
  })
})

describe('Agreement prompts', () => {
  const eligible = agreementPool(all, agreementNouns(all, []), forms, 'multiple-choice')
  const options: ReviewSessionOptions = { eligibleEntries: eligible, challengeLevel: 'multiple-choice', promptDirectionPreference: 'english-to-greek', activity: 'agreement', wordForms: forms, agreementNouns: agreementNouns(all, []) }

  test('a prompt shows the dictionary forms and the case and number, and offers the phrase and two wrong ones', () => {
    const prompt = createAgreementPrompt(byId('kalos:gen.sg.f'), options, () => 0)
    expect(prompt).toMatchObject({ promptText: 'καλός + η γυναίκα', hint: 'gen. sg.', hintRequired: true, expectedAnswer: 'της καλής γυναίκας', activity: 'agreement', partner: byId('gynaika:gen.sg.f') })
    expect(prompt.multipleChoice).toMatchObject({ status: 'available' })
    if (prompt.multipleChoice?.status !== 'available') return
    expect(prompt.multipleChoice.choices.filter(choice => choice.isCorrect).map(choice => choice.text)).toEqual(['της καλής γυναίκας'])
    expect(prompt.multipleChoice.choices).toHaveLength(3)
  })

  test('a saved prompt resumes with its noun and choices; a changed answer or choice is rejected', () => {
    const session = createReviewSession({ ...options, random: () => 0.6 })
    const first = session.nextPrompt()
    if (first.status !== 'ready') throw new Error('no prompt')
    const snapshot = session.snapshot()
    const restored = hydrateReviewSession(options, JSON.parse(JSON.stringify(snapshot)))
    expect(restored?.currentPrompt).toMatchObject({ promptText: first.prompt.promptText, expectedAnswer: first.prompt.expectedAnswer, partner: first.prompt.partner, multipleChoice: first.prompt.multipleChoice })
    const current = snapshot.currentPrompt!
    expect(hydrateReviewSession(options, { ...snapshot, currentPrompt: { ...current, expectedAnswer: 'την κακή γυναίκα' } })).toBeUndefined()
    if (current.multipleChoice?.status !== 'available') throw new Error('no choices')
    const choices = current.multipleChoice.choices.map(choice => choice.isCorrect ? choice : { ...choice, text: 'τον καλό σκύλο' })
    expect(hydrateReviewSession(options, { ...snapshot, currentPrompt: { ...current, multipleChoice: { status: 'available', choices } } })).toBeUndefined()
    expect(hydrateReviewSession({ ...options, activity: 'forms' }, snapshot)).toBeUndefined()
  })
})
