import { describe, expect, test } from 'vitest'
import { answerRowsFor, articlesPool, partnerOf, readingsFor, wordFormsLookup } from './articles'
import { testEntry } from './test/vocabFixture'
import type { Case, Features, Gender, GrammaticalNumber, Person, Tense } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

const formOf = (wordId: string, greek: string, features: Features, pos: 'noun' | 'verb', dictionary: boolean): VocabularyEntry =>
  testEntry(`${wordId}:${Object.values(features).join('.')}`, { wordId, greek, features, pos, isDictionaryForm: dictionary, english: wordId, wordEnglish: wordId })

/** A noun's forms as [case, number, spelling], nominative singular first. */
const noun = (wordId: string, gender: Gender, forms: readonly [Case, GrammaticalNumber, string][]) =>
  forms.map(([grammaticalCase, number, greek], index) => formOf(wordId, greek, { case: grammaticalCase, number, gender }, 'noun', index === 0))

const verb = (wordId: string, forms: readonly [Tense, Person, GrammaticalNumber, string][]) =>
  forms.map(([tense, person, number, greek], index) => formOf(wordId, greek, { tense, voice: 'active', mood: 'ind', person, number }, 'verb', index === 0))

const gynaika = noun('gynaika', 'f', [
  ['nom', 'sg', 'γυναίκα'], ['acc', 'sg', 'γυναίκα'], ['gen', 'sg', 'γυναίκας'], ['voc', 'sg', 'γυναίκα'],
  ['nom', 'pl', 'γυναίκες'], ['acc', 'pl', 'γυναίκες'], ['gen', 'pl', 'γυναικών'], ['voc', 'pl', 'γυναίκες'],
])
const filos = noun('filos', 'm', [
  ['nom', 'sg', 'φίλος'], ['acc', 'sg', 'φίλο'], ['gen', 'sg', 'φίλου'], ['voc', 'sg', 'φίλε'],
  ['nom', 'pl', 'φίλοι'], ['acc', 'pl', 'φίλους'], ['gen', 'pl', 'φίλων'], ['voc', 'pl', 'φίλοι'],
])
const resta = noun('resta', 'n', [['nom', 'pl', 'ρέστα'], ['acc', 'pl', 'ρέστα'], ['gen', 'pl', 'ρέστων'], ['voc', 'pl', 'ρέστα']])
const milao = verb('milao', [
  ['present', '1', 'sg', 'μιλάω'], ['present', '2', 'sg', 'μιλάς'], ['present', '3', 'sg', 'μιλάει'],
  ['present', '1', 'pl', 'μιλάμε'], ['present', '2', 'pl', 'μιλάτε'], ['present', '3', 'pl', 'μιλάνε'],
])
const eimai = verb('eimai', [['present', '1', 'sg', 'είμαι'], ['present', '3', 'sg', 'είναι'], ['present', '3', 'pl', 'είναι']])
const adverb = testEntry('poly', { pos: 'adverb' })
const all = [...gynaika, ...filos, ...resta, ...milao, ...eimai, adverb]
const forms = wordFormsLookup(all)
const values = (rows: ReturnType<typeof answerRowsFor>) => rows.map(row => row.buttons.map(button => button.value))

describe('partnerOf', () => {
  test('gives the article of a noun form, the pronoun of a verb form, and nothing otherwise', () => {
    expect(partnerOf(filos[5])).toBe('τους')
    expect(partnerOf(filos[3])).toBeUndefined()
    expect(partnerOf(milao[3])).toBe('εμείς')
    expect(partnerOf(adverb)).toBeUndefined()
  })
})

describe('articlesPool', () => {
  test('keeps nouns and verbs, leaves out the vocative and other words', () => {
    const pool = articlesPool(all)
    expect(pool.some(entry => entry.features.case === 'voc')).toBe(false)
    expect(pool).not.toContain(adverb)
    expect(pool).toContain(milao[3])
  })

  test('keeps one form per spelling of a word, the first', () => {
    const pool = articlesPool(gynaika).map(entry => entry.greek)
    expect(pool).toEqual(['γυναίκα', 'γυναίκας', 'γυναίκες', 'γυναικών'])
    expect(articlesPool(gynaika)[0].features.case).toBe('nom')
  })

  test('leaves out verbs when the chosen verb forms all take one pronoun (the Dictionary preset)', () => {
    const dictionary = all.filter(entry => entry.isDictionaryForm)
    expect(articlesPool(dictionary).map(entry => entry.wordId)).toEqual(['gynaika', 'filos', 'resta'])
    expect(articlesPool([milao[2], eimai[1]])).toEqual([])
    expect(articlesPool([milao[2], milao[3]])).toHaveLength(2)
  })
})

describe('answerRowsFor', () => {
  test('dictionary forms of singular nouns get ο η το', () => {
    const pool = articlesPool([gynaika[0], filos[0]])
    expect(values(answerRowsFor(pool[0], pool))).toEqual([['ο', 'η', 'το']])
  })

  test('a plural-only noun among nominatives adds οι and τα for the whole review', () => {
    const pool = articlesPool([gynaika[0], filos[0], resta[0]])
    expect(values(answerRowsFor(pool[0], pool))).toEqual([['ο', 'η', 'το'], ['οι', 'τα']])
    expect(values(answerRowsFor(pool[2], pool))).toEqual(values(answerRowsFor(pool[0], pool)))
  })

  test('any other case brings all twelve articles, the same for every noun prompt', () => {
    const pool = articlesPool([...gynaika, ...filos])
    const rows = values(answerRowsFor(pool[0], pool))
    expect(rows.flat()).toHaveLength(12)
    expect(new Set(rows.flat()).size).toBe(12)
    expect(pool.every(entry => JSON.stringify(values(answerRowsFor(entry, pool))) === JSON.stringify(rows))).toBe(true)
  })

  test('verb forms get the six subject pronouns', () => {
    const pool = articlesPool(milao)
    expect(values(answerRowsFor(pool[0], pool))).toEqual([['εγώ', 'εσύ', 'αυτός/αυτή/αυτό'], ['εμείς', 'εσείς', 'αυτοί/αυτές/αυτά']])
    expect(answerRowsFor(pool[0], pool)[0].buttons[2].label).toBe('αυτός/ή/ό')
  })
})

describe('readingsFor', () => {
  test('accepts every article that fits the spelling, the shown form first', () => {
    expect(readingsFor(gynaika[0], forms('gynaika'))).toEqual([
      { answer: 'η', phrase: 'η γυναίκα', label: 'nom. sg.' },
      { answer: 'την', phrase: 'την γυναίκα', label: 'acc. sg.' },
    ])
  })

  test('uses every form of the word in the vocabulary, even ones the Study choices leave out', () => {
    expect(readingsFor(gynaika[0], forms('gynaika')).map(reading => reading.answer)).toEqual(['η', 'την'])
    // Only the accusative form was chosen, but nominative η fits the spelling too.
    expect(readingsFor(gynaika[1], forms('gynaika')).map(reading => reading.answer)).toEqual(['την', 'η'])
  })

  test('only the word\'s own gender counts', () => {
    expect(readingsFor(filos[5], forms('filos')).map(reading => reading.answer)).toEqual(['τους'])
  })

  test('names every form one answer stands for', () => {
    expect(readingsFor(resta[0], forms('resta'))).toEqual([{ answer: 'τα', phrase: 'τα ρέστα', label: 'nom. pl. or acc. pl.' }])
  })

  test('a verb spelled alike in two persons accepts both pronouns', () => {
    expect(readingsFor(eimai[1], forms('eimai')).map(reading => reading.answer)).toEqual(['αυτός/αυτή/αυτό', 'αυτοί/αυτές/αυτά'])
    expect(readingsFor(milao[3], forms('milao'))).toEqual([{ answer: 'εμείς', phrase: 'εμείς μιλάμε', label: 'present, 1st pl.' }])
  })
})
