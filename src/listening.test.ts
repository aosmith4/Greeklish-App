import { describe, expect, test } from 'vitest'
import { listeningPool, soundKey, soundsAlikeLookup, spokenText } from './listening'
import { createListeningPrompt, createReviewSession, hydrateReviewSession, type ReviewSessionOptions } from './reviewEngine'
import { testEntry } from './test/vocabFixture'
import type { Features } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

const same = (a: string, b: string) => soundKey(a) === soundKey(b)

describe('words that sound alike', () => {
  test('letters with one sound are merged: ι η υ ει οι, ο ω, ε αι', () => {
    expect(same('καλή', 'καλοί')).toBe(true)
    expect(same('φίλη', 'φίλοι')).toBe(true)
    expect(same('η φίλη', 'οι φίλοι')).toBe(true)
    expect(same('λείπω', 'λύπω')).toBe(true)
    expect(same('ώρα', 'όρα')).toBe(true)
    expect(same('παιδιά', 'πεδιά')).toBe(true)
    // ου, α and the consonants keep their own sounds.
    expect(same('φίλους', 'φίλες')).toBe(false)
    expect(same('καλά', 'καλή')).toBe(false)
  })

  test('the accent is kept, since stress can be heard', () => {
    expect(same('πότε', 'ποτέ')).toBe(false)
    expect(same('ρολόι', 'ρολοΐ')).toBe(false)
    // An accent on the first letter of a pair splits it: ρολόι is ο then ι, not οι.
    expect(soundKey('ρολόι')).toBe('ρoλo\u0301i')
  })

  test('doubled consonants are said once, but γγ is ng', () => {
    expect(same('θάλασσα', 'θάλασα')).toBe(true)
    expect(same('Αγγλία', 'Αγλία')).toBe(false)
  })

  test('capitals, punctuation and a final ς do not count; words stay apart', () => {
    expect(same('Γεια σας!', 'γεια σας')).toBe(true)
    expect(same('καλός', 'καλόσ')).toBe(true)
    expect(same('για σας', 'γιασας')).toBe(false)
  })
})

const noun = (id: string, wordId: string, greek: string, english: string, features: Features): VocabularyEntry =>
  testEntry(id, { wordId, greek, english, pos: 'noun', features, isDictionaryForm: features.case === 'nom' && features.number === 'sg' })
const word = (id: string, greek: string, english: string, wordId = id): VocabularyEntry => testEntry(id, { wordId, greek, english })
const fili = noun('fili:nom.sg.f', 'fili', 'φίλη', 'friend (female)', { case: 'nom', number: 'sg', gender: 'f' })
const filoi = noun('filos:nom.pl.m', 'filos', 'φίλοι', 'friends', { case: 'nom', number: 'pl', gender: 'm' })
const filous = noun('filos:acc.pl.m', 'filos', 'φίλους', 'friends', { case: 'acc', number: 'pl', gender: 'm' })
const kali = word('kalos:f', 'καλή', 'good', 'kalos')
const kaloi = word('kalos:m.pl', 'καλοί', 'good (plural)', 'kalos')
const kales1 = word('kalos:f.nom.pl', 'καλές', 'good', 'kalos')
const kales2 = word('kalos:f.acc.pl', 'καλές', 'good', 'kalos')
const others = [word('nero', 'νερό', 'water'), word('psomi', 'ψωμί', 'bread'), word('spiti', 'σπίτι', 'house'), word('ena', 'ένα', 'one')]
const vocabulary = [fili, filoi, filous, kali, kaloi, kales1, kales2, ...others]

describe('what is spoken, and which forms are asked', () => {
  test('nouns are spoken with their article, as Meaning shows them', () => {
    expect(spokenText(fili)).toBe('η φίλη')
    expect(spokenText(filous)).toBe('τους φίλους')
    expect(spokenText(kali)).toBe('καλή')
  })

  test('every form of the vocabulary that sounds the same is found, of any word', () => {
    const alike = soundsAlikeLookup(vocabulary)
    expect(alike(fili).map(entry => entry.id)).toEqual([fili.id, filoi.id])
    expect(alike(kali).map(entry => entry.id)).toEqual([kali.id, kaloi.id])
    expect(alike(others[0])).toEqual([others[0]])
  })

  test('forms of one word that sound alike are asked once; other words are not merged', () => {
    expect(listeningPool(vocabulary).map(entry => entry.id)).toEqual([fili.id, filoi.id, filous.id, kali.id, kales1.id, ...others.map(entry => entry.id)])
  })
})

describe('a Listening prompt', () => {
  const options: ReviewSessionOptions = { eligibleEntries: vocabulary, challengeLevel: 'multiple-choice', promptDirectionPreference: 'greek-to-english', activity: 'listening', soundsAlike: soundsAlikeLookup(vocabulary) }

  test('is answered in English; every meaning of a form that sounds the same is right', () => {
    const prompt = createListeningPrompt(fili, options, 'loose-answer')
    expect(prompt).toMatchObject({ activity: 'listening', direction: 'greek-to-english', requiredAnswerLanguage: 'English', promptText: 'η φίλη', expectedAnswer: 'friend (female)', hintRequired: false })
    expect(prompt.hint).toBeUndefined()
    expect(prompt.acceptedAnswers).toEqual(expect.arrayContaining(['friend (female)', 'friends']))
    expect(prompt.alsoAccepted).toEqual(['friends'])
  })

  test('never offers a meaning of a form that sounds the same as a wrong choice', () => {
    for (let seed = 0; seed < 20; seed += 1) {
      let n = seed
      const prompt = createListeningPrompt(kali, options, 'multiple-choice', () => { n += 1; return (n * 0.6180339887) % 1 })
      expect(prompt.multipleChoice?.status).toBe('available')
      const wrong = prompt.multipleChoice!.status === 'available' ? prompt.multipleChoice!.choices.filter(choice => !choice.isCorrect).map(choice => choice.text) : []
      expect(wrong).not.toContain('good (plural)')
      expect(wrong).not.toContain('good')
    }
  })

  test('a session records Listening as answered in English, and a saved prompt is restored as it was', () => {
    let n = 0
    const session = createReviewSession({ ...options, eligibleEntries: listeningPool(vocabulary), random: () => { n += 1; return (n * 0.6180339887) % 1 } })
    const first = session.nextPrompt()
    if (first.status !== 'ready') throw new Error('no prompt')
    expect(first.prompt.direction).toBe('greek-to-english')
    const restored = hydrateReviewSession({ ...options, eligibleEntries: listeningPool(vocabulary) }, JSON.parse(JSON.stringify(session.snapshot())))
    expect(restored?.currentPrompt).toMatchObject({ promptText: first.prompt.promptText, multipleChoice: first.prompt.multipleChoice, acceptedAnswers: first.prompt.acceptedAnswers })
  })
})
