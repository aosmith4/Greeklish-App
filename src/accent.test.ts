import { describe, expect, test } from 'vitest'
import { activityEntries } from './activeReview'
import { wordFormsLookup } from './articles'
import { accentPool, accentTargets, accentWord, candidateTargets } from './accent'
import { createAccentPrompt, createReviewSession, hydrateReviewSession, type ReviewSessionOptions } from './reviewEngine'
import { spellingLookup } from './spelling'
import { testEntry } from './test/vocabFixture'
import { accentedOn, withoutAccents, writtenSyllables } from './vocab/greekText'
import type { Features, PartOfSpeech } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

const formOf = (wordId: string, greek: string, english: string, features: Features = {}, pos: PartOfSpeech = 'noun', dictionary = true, alt: string[] = []): VocabularyEntry =>
  testEntry(`${wordId}:${greek}`, { wordId, greek, english, features, pos, isDictionaryForm: dictionary, wordGreek: wordId, alt })

/** The syllables of a word joined by dots, the accented one in brackets. */
const split = (word: string) => writtenSyllables(word).map(syllable => syllable.accented ? `[${syllable.text}]` : syllable.text).join('·')

describe('written syllables', () => {
  test('one per vowel or digraph; consonant groups that can begin a word go with the next vowel', () => {
    expect(split('καλός')).toBe('κα·[λός]')
    expect(split('άντρας')).toBe('[ά]·ντρας')
    expect(split('θάλασσα')).toBe('[θά]·λασ·σα')
    expect(split('οικογένεια')).toBe('οι·κο·[γέ]·νει·α')
    expect(split('αυτοκίνητο')).toBe('αυ·το·[κί]·νη·το')
    expect(split('εστράφη')).toBe('ε·[στρά]·φη')
    expect(split('Σαββατοκύριακο')).toBe('Σαβ·βα·το·[κύ]·ρι·α·κο')
  })

  test('synizesis is not joined, so καρδιά and καρδία differ only in which syllable is accented', () => {
    expect(split('καρδιά')).toBe('καρ·δι·[ά]')
    expect(split('καρδία')).toBe('καρ·[δί]·α')
    expect(split('παιδιά')).toBe('παι·δι·[ά]')
  })

  test('an accent on the first vowel or a diaeresis keeps two vowels apart', () => {
    expect(split('τσάι')).toBe('[τσά]·ι')
    expect(split('ρολόι')).toBe('ρο·[λό]·ι')
    expect(split('πρωτεΐνη')).toBe('πρω·τε·[ΐ]·νη')
  })

  test('removing an accent that kept two vowels apart writes a diaeresis; putting one back drops it', () => {
    expect(withoutAccents('τσάι')).toBe('τσαϊ')
    expect(withoutAccents('ρολόι')).toBe('ρολοϊ')
    expect(withoutAccents('πρωτεΐνη')).toBe('πρωτεϊνη')
    expect(withoutAccents('οικογένεια')).toBe('οικογενεια')
    expect(accentedOn('τσαϊ', 0)).toBe('τσάι')
    expect(accentedOn('τσαϊ', 1)).toBe('τσαΐ')
    expect(accentedOn('καλός', 0)).toBe('κάλος')
    expect(accentedOn('ευκολος', 0)).toBe('εύκολος')
  })
})

describe('candidate words', () => {
  const shown = (spelling: string) => candidateTargets(spelling).map(target => `${target.display} ${target.syllables.join('·')} ${target.answer}`)

  test('the buttons split the word as it is shown, unaccented, and the answer is the accented syllable', () => {
    expect(shown('καλός')).toEqual(['καλος κα·λος 1'])
    expect(shown('τσάι')).toEqual(['τσαϊ τσα·ϊ 0'])
    expect(shown('Αθήνα')).toEqual(['Αθηνα Α·θη·να 1'])
  })

  test('in a phrase each accented word is asked on its own, keeping its punctuation and the other accents', () => {
    expect(shown('τεχνική εταιρεία')).toEqual(['τεχνικη εταιρεία τε·χνι·κη 2', 'τεχνική εταιρεια ε·ται·ρει·α 2'])
    expect(shown('καλημέρα!')).toEqual(['καλημερα! κα·λη·με·ρα 2'])
  })

  test('monosyllables, unaccented words, double accents and words with a slash are never asked', () => {
    expect(shown('και')).toEqual([])
    expect(shown('ποιος')).toEqual([])
    expect(shown('γεια σου!')).toEqual([])
    expect(shown('το νούμερό σου')).toEqual([])
    expect(shown('καλώς τον/την/το!')).toEqual(['καλως τον/την/το! κα·λως 1'])
  })
})

describe('words checked against the vocabulary (never mark a right answer wrong)', () => {
  test('a word another syllable could carry in an alternative spelling is not asked', () => {
    const ilios = formOf('ilios', 'ηλίου', 'of the sun', { case: 'gen', number: 'sg' }, 'noun', false, ['ήλιου'])
    expect(accentTargets(ilios, spellingLookup([ilios]))).toEqual([])
  })

  test('a word with the same meaning and label rules the word out; another meaning does not', () => {
    const potePast = formOf('pote', 'πότε', 'when')
    const never = formOf('pote2', 'ποτέ', 'never')
    expect(accentTargets(potePast, spellingLookup([potePast, never]))).toHaveLength(1)
    const synonym = formOf('pote3', 'ποτέ', 'when')
    expect(accentTargets(potePast, spellingLookup([potePast, synonym]))).toEqual([])
  })

  test('the pool keeps forms with a word to ask, once per spelling of a word', () => {
    const kai = formOf('kai', 'και', 'and', {}, 'conjunction')
    const nom = formOf('gynaika', 'γυναίκα', 'woman', { case: 'nom', number: 'sg' }, 'noun', true)
    const acc = { ...formOf('gynaika', 'γυναίκα', 'woman', { case: 'acc', number: 'sg' }, 'noun', false), id: 'gynaika:acc' }
    const all = [kai, nom, acc]
    expect(accentPool(all, spellingLookup(all)).map(entry => entry.id)).toEqual([nom.id])
    expect(activityEntries(all, { activity: 'accent', challengeLevel: 'loose-answer' }, wordFormsLookup(all))).toEqual([nom])
  })
})

describe('Accent prompts', () => {
  const gynaikon = formOf('gynaika', 'γυναικών', 'of the women', { case: 'gen', number: 'pl' }, 'noun', false)
  const phrase = formOf('techniki-etaireia', 'τεχνική εταιρεία', 'technical company')
  const options: ReviewSessionOptions = { eligibleEntries: [gynaikon, phrase], challengeLevel: 'multiple-choice', promptDirectionPreference: 'english-to-greek', activity: 'accent' }

  test('a prompt shows the word unaccented, one button per syllable with one right, and the label for other forms', () => {
    const prompt = createAccentPrompt(gynaikon, options)
    expect(prompt).toMatchObject({ promptText: 'γυναικων', expectedAnswer: '2', acceptedAnswers: ['2'], hint: 'gen. pl.', activity: 'accent', challengeLevel: 'multiple-choice' })
    expect(prompt.answerRows).toEqual([{ label: 'Syllables', buttons: ['γυ', 'ναι', 'κων'].map((label, index) => ({ value: String(index), label })) }])
    expect(createAccentPrompt(phrase, options, () => 0.9).promptText).toBe('τεχνική εταιρεια')
  })

  test('a saved prompt resumes with its word, and a word the form does not have is rejected', () => {
    const session = createReviewSession({ ...options, random: () => 0.9 })
    const first = session.nextPrompt()
    if (first.status !== 'ready') throw new Error('no prompt')
    const snapshot = session.snapshot()
    const restored = hydrateReviewSession(options, JSON.parse(JSON.stringify(snapshot)))
    expect(restored?.currentPrompt).toMatchObject({ promptText: first.prompt.promptText, expectedAnswer: first.prompt.expectedAnswer, answerRows: first.prompt.answerRows })
    const tampered = { ...snapshot, currentPrompt: { ...snapshot.currentPrompt!, promptText: 'γυναικες' } }
    expect(hydrateReviewSession(options, tampered)).toBeUndefined()
    expect(hydrateReviewSession({ ...options, activity: 'spelling' }, snapshot)).toBeUndefined()
  })
})

describe('the asked word in place', () => {
  test('finds the word in a phrase, keeps its punctuation, and cuts the accented word at the same syllables', () => {
    const [target] = candidateTargets('τεχνική εταιρεία').filter((candidate) => candidate.part === 2)
    const word = accentWord(target.display, 'τεχνική εταιρεία', target.syllables)!
    expect(word.before).toBe('τεχνική ')
    expect(word.after).toBe('')
    expect(word.accented.join('')).toBe('εταιρεία')
    expect(word.accented).toHaveLength(target.syllables.length)
    // An accent that kept two vowels apart is shown as a diaeresis; the accented word puts the accent back.
    const [tsai] = candidateTargets('τσάι')
    expect(accentWord(tsai.display, 'τσάι', tsai.syllables)!.accented).toEqual(['τσά', 'ι'])
    expect(accentWord('καλημερα!', 'καλημέρα!', ['κα', 'λη', 'με', 'ρα'])).toEqual({ before: '', after: '!', accented: ['κα', 'λη', 'μέ', 'ρα'] })
    expect(accentWord('κατι αλλο', 'κάτι άλλο', ['ε', 'να'])).toBeUndefined()
  })
})
