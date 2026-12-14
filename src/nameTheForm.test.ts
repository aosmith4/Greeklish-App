import { describe, expect, test } from 'vitest'
import { wordFormsLookup } from './articles'
import { answerOf, groupsFor, namedReadings, namePool } from './nameTheForm'
import { createNamePrompt, createReviewSession, hydrateReviewSession, type ReviewSessionOptions } from './reviewEngine'
import { testEntry } from './test/vocabFixture'
import type { Case, Features, Gender, GrammaticalNumber, PartOfSpeech, Person, Tense } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

const formOf = (wordId: string, greek: string, features: Features, pos: PartOfSpeech, dictionary: boolean): VocabularyEntry =>
  testEntry(`${wordId}:${Object.values(features).join('.')}`, { wordId, greek, features, pos, isDictionaryForm: dictionary, english: `${wordId} ${greek}`, wordGreek: wordId })

const noun = (wordId: string, gender: Gender, forms: readonly [Case, GrammaticalNumber, string][]) =>
  forms.map(([grammaticalCase, number, greek], index) => formOf(wordId, greek, { case: grammaticalCase, number, gender }, 'noun', index === 0))
const verb = (wordId: string, forms: readonly [Tense, Person, GrammaticalNumber, string][]) =>
  forms.map(([tense, person, number, greek], index) => formOf(wordId, greek, { tense, voice: 'active', mood: 'ind', person, number }, 'verb', index === 0))

const gynaika = noun('gynaika', 'f', [
  ['nom', 'sg', 'γυναίκα'], ['acc', 'sg', 'γυναίκα'], ['gen', 'sg', 'γυναίκας'], ['voc', 'sg', 'γυναίκα'],
  ['nom', 'pl', 'γυναίκες'], ['acc', 'pl', 'γυναίκες'], ['gen', 'pl', 'γυναικών'], ['voc', 'pl', 'γυναίκες'],
])
const resta = noun('resta', 'n', [['nom', 'pl', 'ρέστα'], ['acc', 'pl', 'ρέστα'], ['gen', 'pl', 'ρέστων'], ['voc', 'pl', 'ρέστα']])
const eimai = verb('eimai', [
  ['present', '1', 'sg', 'είμαι'], ['present', '3', 'sg', 'είναι'], ['present', '3', 'pl', 'είναι'], ['past', '1', 'pl', 'ήμασταν'],
])
const kalos = [
  formOf('kalos', 'καλός', { case: 'nom', number: 'sg', gender: 'm' }, 'adjective', true),
  formOf('kalos', 'καλές', { case: 'nom', number: 'pl', gender: 'f' }, 'adjective', false),
  formOf('kalos', 'καλές', { case: 'acc', number: 'pl', gender: 'f' }, 'adjective', false),
  formOf('kalos', 'καλή', { case: 'nom', number: 'sg', gender: 'f' }, 'adjective', false),
]
/** εγώ: the nominative has no strong or weak form, so it cannot be named with them. */
const ego = [
  formOf('ego', 'εγώ', { case: 'nom', number: 'sg' }, 'pronoun', true),
  formOf('ego', 'εμένα', { case: 'acc', number: 'sg', emphasis: 'strong' }, 'pronoun', false),
  formOf('ego', 'με', { case: 'acc', number: 'sg', emphasis: 'weak' }, 'pronoun', false),
  formOf('ego', 'εμείς', { case: 'nom', number: 'pl' }, 'pronoun', false),
]
const adverb = testEntry('poly', { pos: 'adverb' })
const all = [...gynaika, ...resta, ...eimai, ...kalos, ...ego, adverb]
const forms = wordFormsLookup(all)

describe('groups', () => {
  test('only grammar that varies between a word’s forms is asked', () => {
    expect(groupsFor(forms('gynaika'))).toEqual([{ group: 'case', values: ['nom', 'acc', 'gen', 'voc'] }, { group: 'number', values: ['sg', 'pl'] }])
    expect(groupsFor(forms('resta'))).toEqual([{ group: 'case', values: ['nom', 'acc', 'gen', 'voc'] }])
    expect(groupsFor(forms('kalos')).map(g => g.group)).toEqual(['gender', 'case', 'number'])
    expect(groupsFor(forms('poly'))).toEqual([])
  })

  test('verbs pick tense, then person and number together', () => {
    expect(groupsFor(forms('eimai'))).toEqual([{ group: 'tense', values: ['present', 'past'] }, { group: 'person', values: ['1sg', '3sg', '1pl', '3pl'] }])
    expect(answerOf(eimai[3], groupsFor(forms('eimai')))).toBe('past 1pl')
  })
})

describe('readings', () => {
  test('every form spelled alike is a right answer, the shown form first', () => {
    expect(namedReadings(kalos[1], forms('kalos'))).toEqual([{ answer: 'f nom pl', label: 'fem. nom. pl.' }, { answer: 'f acc pl', label: 'fem. acc. pl.' }])
    expect(namedReadings(eimai[1], forms('eimai')).map(r => r.answer)).toEqual(['present 3sg', 'present 3pl'])
    expect(namedReadings(gynaika[1], forms('gynaika')).map(r => r.answer)).toEqual(['acc sg', 'nom sg', 'voc sg'])
  })
})

describe('pool', () => {
  test('leaves out dictionary forms, one-form words, forms that cannot be named, and repeated spellings', () => {
    const pool = namePool(all, forms).map(e => e.id)
    expect(pool).not.toContain(gynaika[0].id)
    expect(pool).toContain(gynaika[1].id)
    // γυναίκα (voc. sg.) looks like the acc. sg. already kept.
    expect(pool).not.toContain(gynaika[3].id)
    expect(pool).not.toContain(adverb.id)
    expect(pool).toContain(ego[1].id)
    expect(pool).not.toContain(ego[3].id)
    expect(namePool(all.filter(e => e.isDictionaryForm), forms)).toEqual([])
  })
})

describe('engine', () => {
  const options = (overrides: Partial<ReviewSessionOptions> = {}): ReviewSessionOptions => ({
    eligibleEntries: namePool(all, forms), challengeLevel: 'multiple-choice', promptDirectionPreference: 'english-to-greek',
    activity: 'name', wordForms: forms, random: () => 0.4, ...overrides,
  })

  test('a prompt shows the form alone, with its groups and every right answer', () => {
    expect(createNamePrompt(kalos[2], options())).toMatchObject({
      activity: 'name', promptText: 'καλές', expectedAnswer: 'f acc pl', acceptedAnswers: ['f acc pl', 'f nom pl'], hintRequired: false,
      grammarGroups: groupsFor(forms('kalos')),
    })
  })

  test('a session restores its prompt exactly', () => {
    const session = createReviewSession(options())
    const first = session.nextPrompt()
    if (first.status !== 'ready') throw new Error('no prompt')
    const snapshot = JSON.parse(JSON.stringify(session.snapshot()))
    expect(snapshot.activity).toBe('name')
    expect(hydrateReviewSession(options(), snapshot)?.currentPrompt).toEqual(first.prompt)
    expect(hydrateReviewSession(options({ activity: 'articles' }), snapshot)).toBeUndefined()
  })
})
