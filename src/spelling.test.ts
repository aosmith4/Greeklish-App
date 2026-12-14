import { describe, expect, test } from 'vitest'
import { activityEntries } from './activeReview'
import { wordFormsLookup } from './articles'
import { createReviewSession, createSpellingPrompt, hydrateReviewSession, type ReviewSessionOptions } from './reviewEngine'
import { candidateGaps, fill, spellingGaps, spellingLookup, spellingPool } from './spelling'
import { testEntry } from './test/vocabFixture'
import type { Features, PartOfSpeech } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

const formOf = (wordId: string, greek: string, english: string, features: Features = {}, pos: PartOfSpeech = 'adjective', dictionary = true, alt: string[] = []): VocabularyEntry =>
  testEntry(`${wordId}:${greek}`, { wordId, greek, english, features, pos, isDictionaryForm: dictionary, wordGreek: wordId, alt })

/** Each gap as it is shown, with its options: "κ_λός ι η υ ει οι". */
const shown = (spelling: string) => candidateGaps(spelling).map(gap => `${gap.display} ${gap.options.join(' ')}`)

describe('candidate gaps', () => {
  test('each vowel sound that can be spelled another way is a gap, digraphs whole, accents kept on the options', () => {
    expect(shown('καλός')).toEqual(['καλ_ς ό ώ'])
    expect(shown('μιλάει')).toEqual(['μ_λάει ι η υ ει οι', 'μιλά_ ι η υ ει οι'])
    expect(shown('καλές')).toEqual(['καλ_ς έ αί'])
    expect(shown('οικογένεια')).toEqual(['_κογένεια ι η υ ει οι', 'οικ_γένεια ο ω', 'οικογ_νεια έ αί', 'οικογέν_α ι η υ ει οι'])
  })

  test('α, ου, αυ and ευ are never gaps: they have one spelling, and the υ of αυ and ευ is not /i/', () => {
    expect(candidateGaps('γάτα')).toEqual([])
    expect(shown('μπουφάν')).toEqual([])
    expect(shown('αυτοκίνητο').map(text => text.split(' ')[0])).toEqual(['αυτ_κίνητο', 'αυτοκ_νητο', 'αυτοκίν_το', 'αυτοκίνητ_'])
    expect(shown('Δευτέρα')).toEqual(['Δευτ_ρα έ αί'])
  })

  test('an accent on the first letter or a diaeresis splits a pair, and letters next to a diaeresis are left alone', () => {
    // ρολόι: ό and ι are two sounds; ι after an accented ό can be any /i/ spelling.
    expect(shown('ρολόι')).toEqual(['ρ_λόι ο ω', 'ρολ_ι ό ώ', 'ρολό_ ι η υ ει οι'])
    expect(shown('πρωτεΐνη')).toEqual(['πρ_τεΐνη ο ω', 'πρωτεΐν_ ι η υ ει οι'])
  })

  test('a gap where an option would join a neighbour into another sound is left out', () => {
    // βοηθάω: ι or υ after ο would make οι or ου.
    expect(shown('βοηθάω')).toEqual(['β_ηθάω ο ω', 'βοηθά_ ο ω'])
  })

  test('capital letters are never gaps', () => {
    expect(shown('Αθήνα')).toEqual(['Αθ_να ί ή ύ εί οί'])
    expect(shown('Όλυμπος').map(text => text.split(' ')[0])).toEqual(['Όλ_μπος', 'Όλυμπ_ς'])
  })

  test('fill puts an option in the gap', () => {
    const [gap] = candidateGaps('καλός')
    expect(fill(gap, 'ώ')).toBe('καλώς')
  })
})

describe('gaps checked against the vocabulary (never mark a right answer wrong)', () => {
  test('a gap another option fills with an alternative spelling of the form is left out', () => {
    const etaireia = formOf('etaireia', 'εταιρεία', 'company', { case: 'nom', number: 'sg', gender: 'f' }, 'noun', true, ['εταιρία'])
    expect(spellingGaps(etaireia, spellingLookup([etaireia])).map(gap => gap.display)).toEqual(['_ταιρεία', 'ετ_ρεία'])
  })

  test('a word with the same meaning and label rules a gap out; a different label does not', () => {
    const kaliNom = formOf('kalos', 'καλή', 'good', { case: 'nom', number: 'sg', gender: 'f' }, 'adjective', false)
    const kaloiNom = formOf('kalos', 'καλοί', 'good', { case: 'nom', number: 'pl', gender: 'm' }, 'adjective', false)
    // καλ_ shows "good · fem. nom. sg.", so καλοί (masc. nom. pl.) is wrong for it and the gap is kept.
    expect(spellingGaps(kaliNom, spellingLookup([kaliNom, kaloiNom])).map(gap => gap.display)).toEqual(['καλ_'])
    const synonym = formOf('other', 'καλοί', 'good', { case: 'nom', number: 'sg', gender: 'f' }, 'adjective', false)
    expect(spellingGaps(kaliNom, spellingLookup([kaliNom, synonym]))).toEqual([])
  })

  test('a dictionary form shows no label, so any form with its meaning rules a gap out', () => {
    const kalos = formOf('kalos', 'καλός', 'good', { case: 'nom', number: 'sg', gender: 'm' }, 'adjective', true)
    const kalos2 = formOf('kalos', 'καλώς', 'good', { case: 'acc', number: 'pl', gender: 'm' }, 'adjective', false)
    expect(spellingGaps(kalos, spellingLookup([kalos, kalos2]))).toEqual([])
    // A word with another meaning does not.
    const welcome = formOf('kalos-adv', 'καλώς', 'well', {}, 'adverb', true)
    expect(spellingGaps(kalos, spellingLookup([kalos, welcome]))).toHaveLength(1)
  })

  test('the pool keeps forms with a gap, once per spelling of a word', () => {
    const gata = formOf('gata', 'γάτα', 'cat', {}, 'noun')
    const nom = formOf('gynaika', 'γυναίκα', 'woman', { case: 'nom', number: 'sg' }, 'noun', true)
    const acc = { ...formOf('gynaika', 'γυναίκα', 'woman', { case: 'acc', number: 'sg' }, 'noun', false), id: 'gynaika:acc' }
    const all = [gata, nom, acc]
    expect(spellingPool(all, spellingLookup(all)).map(entry => entry.id)).toEqual([nom.id])
    expect(activityEntries(all, { activity: 'spelling', challengeLevel: 'loose-answer' }, wordFormsLookup(all))).toEqual([nom])
  })
})

describe('Spelling prompts', () => {
  const milaei = formOf('milao', 'μιλάει', 'speaks', { tense: 'present', voice: 'active', mood: 'ind', person: '3', number: 'sg' }, 'verb', false)
  const kalos = formOf('kalos', 'καλός', 'good', { case: 'nom', number: 'sg', gender: 'm' }, 'adjective', true)
  const options: ReviewSessionOptions = { eligibleEntries: [milaei, kalos], challengeLevel: 'multiple-choice', promptDirectionPreference: 'english-to-greek', activity: 'spelling' }

  test('a prompt shows the gap, one row of buttons with one right, and the label for forms other than the dictionary form', () => {
    const prompt = createSpellingPrompt(milaei, options, () => 0.9)
    expect(prompt).toMatchObject({ promptText: 'μιλά_', expectedAnswer: 'ει', acceptedAnswers: ['ει'], hint: 'present, 3rd sg.', hintRequired: true, activity: 'spelling', challengeLevel: 'multiple-choice' })
    expect(prompt.answerRows).toEqual([{ label: 'The /i/ sound', buttons: ['ι', 'η', 'υ', 'ει', 'οι'].map(value => ({ value, label: value })) }])
    const dictionary = createSpellingPrompt(kalos, options)
    expect(dictionary.hint).toBeUndefined()
    expect(dictionary.answerRows?.[0].buttons.map(button => button.value)).toEqual(['ό', 'ώ'])
  })

  test('a saved prompt resumes with its gap, and a gap the form no longer has is rejected', () => {
    const session = createReviewSession({ ...options, random: () => 0.9 })
    const first = session.nextPrompt()
    if (first.status !== 'ready') throw new Error('no prompt')
    const snapshot = session.snapshot()
    const restored = hydrateReviewSession(options, JSON.parse(JSON.stringify(snapshot)))
    expect(restored?.currentPrompt).toMatchObject({ promptText: first.prompt.promptText, expectedAnswer: first.prompt.expectedAnswer, answerRows: first.prompt.answerRows })
    const tampered = { ...snapshot, currentPrompt: { ...snapshot.currentPrompt!, promptText: 'κ_λός' } }
    expect(hydrateReviewSession(options, tampered)).toBeUndefined()
    // A Spelling session never resumes as another activity.
    expect(hydrateReviewSession({ ...options, activity: 'articles' }, snapshot)).toBeUndefined()
  })
})
