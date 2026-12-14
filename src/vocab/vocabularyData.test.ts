import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { definiteArticle, formId, subjectPronoun } from './grammar'
import { accentProblem, syllableCount } from './greekText'
import { readVocabularyData } from './vocabularyData'

const CHAPTERS = 'id,title\n1,Welcome\nnumbers,Numbers\n'
const WORDS_HEADER = 'id,greek,english,english_note,pos,gender,paradigm,chapter,tags\n'
const FORMS_HEADER = 'word_id,greek,alt,case,number,gender,tense,voice,mood,person,emphasis,english\n'
const SKYLOS_FORMS = [
  'skylos,σκύλος,,nom,sg,m,,,,,,dog',
  'skylos,σκύλο,,acc,sg,m,,,,,,dog',
  'skylos,σκύλου,,gen,sg,m,,,,,,of the dog',
  'skylos,σκύλε,,voc,sg,m,,,,,,dog!',
  'skylos,σκύλοι,,nom,pl,m,,,,,,dogs',
  'skylos,σκύλους,,acc,pl,m,,,,,,dogs',
  'skylos,σκύλων,,gen,pl,m,,,,,,of the dogs',
  'skylos,σκύλοι,,voc,pl,m,,,,,,dogs!',
]

function read(words: string[], forms: string[], chapters = CHAPTERS) {
  return readVocabularyData(chapters, WORDS_HEADER + words.join('\n'), FORMS_HEADER + forms.join('\n'))
}
const messages = (result: ReturnType<typeof read>) => result.issues.map((issue) => issue.message)

describe('readVocabularyData', () => {
  it('accepts a complete noun and an invariable word', () => {
    const result = read(['skylos,σκύλος,dog,,noun,m,,1,', 'ki,και,and,,conjunction,,,1,linking-words'], [...SKYLOS_FORMS, 'ki,και,,,,,,,,,,and'])
    expect(result.issues).toEqual([])
    expect(result.words.map((word) => word.id)).toEqual(['skylos', 'ki'])
    expect(result.words[1].tags).toEqual(['linking-words'])
    expect(result.forms).toHaveLength(9)
  })

  it('reports missing and extra forms against the paradigm', () => {
    const result = read(['skylos,σκύλος,dog,,noun,m,,1,'], [...SKYLOS_FORMS.slice(0, 7), 'skylos,σκύλο,,acc,sg,m,past,,,,,dog'])
    expect(messages(result)).toContain('"skylos" (noun) is missing 1 form(s): voc.pl.m')
    expect(messages(result).some((message) => message.includes('has no form acc.sg.m.past'))).toBe(true)
  })

  it('rejects two words that read the same in English unless a note tells them apart', () => {
    const forms = ['os,ως,,,,,,,,,,until', 'mechri,μέχρι,,,,,,,,,,until']
    expect(messages(read(['os,ως,until,,conjunction,,,1,', 'mechri,μέχρι,until,,preposition,,invariable,1,'], forms))).toEqual([
      '"mechri" and "os" both read "until" in English; add an english_note to tell them apart',
    ])
    expect(read(['os,ως,until,formal word,conjunction,,,1,', 'mechri,μέχρι,until,,preposition,,invariable,1,'], forms).issues).toEqual([])
  })

  it('requires the dictionary form to equal the word', () => {
    const forms = [...SKYLOS_FORMS]; forms[0] = 'skylos,σκυλος,,nom,sg,m,,,,,,dog'
    const result = read(['skylos,σκύλος,dog,,noun,m,,1,'], forms)
    expect(messages(result)).toContain('Dictionary form "σκυλος" must equal the word\'s greek "σκύλος"')
  })

  it('checks ids, part of speech, gender, chapter and feature values', () => {
    const result = read(['Bad Id,σκύλος,dog,,noun,,,7,', 'x,και,and,,glue,,,,'], ['x,και,,dat,,,,,,,,and'])
    expect(messages(result)).toEqual(expect.arrayContaining([
      'id "Bad Id" must be lowercase Latin letters, digits and single hyphens',
      'Nouns need a gender: m, f or n',
      'chapter "7" is not in chapters.csv',
      'pos "glue" must be one of: noun, adjective, verb, pronoun, number, preposition, adverb, conjunction, interjection, expression',
      'word_id "x" is not in words.csv',
    ]))
  })

  it('reports accent mistakes and English text in Greek fields', () => {
    const result = read(['nai,ναί,yes,,adverb,,,1,', 'ochi,οχι,no,,adverb,,,1,', 'mix,και and,and,,conjunction,,,1,'], ['nai,ναί,,,,,,,,,,yes', 'ochi,οχι,,,,,,,,,,no', 'mix,και and,,,,,,,,,,and'])
    expect(messages(result)).toEqual(expect.arrayContaining([
      'greek: "ναί" has one syllable and should have no accent',
      'greek: "οχι" should have exactly one accent; found 0',
      'greek "και and" must contain only Greek letters and punctuation',
    ]))
  })

  it('accepts named chapters and sorts book chapters first', () => {
    const result = read(['ki,και,and,,conjunction,,,numbers,'], ['ki,και,,,,,,,,,,and'], 'id,title\nnumbers,Numbers\n10,Food\n2,Communicate\n')
    expect(result.issues).toEqual([])
    expect(result.chapters).toEqual([
      { id: '2', title: 'Communicate', number: 2 },
      { id: '10', title: 'Food', number: 10 },
      { id: 'numbers', title: 'Numbers' },
    ])
    expect(result.words[0].chapter).toBe('numbers')
  })

  it('requires strong and weak forms for personal pronouns', () => {
    const result = read(['ego,εγώ,I,,pronoun,,personal-pronoun,1,'], ['ego,εγώ,,nom,sg,,,,,,,I', 'ego,με,,acc,sg,,,,,,weak,me'])
    expect(messages(result).some((message) => message.startsWith('"ego" (personal-pronoun) is missing 8 form(s): acc.sg.strong, gen.sg.strong, gen.sg.weak'))).toBe(true)
  })

  it('gives αυτός strong and weak forms for every gender and number', () => {
    const result = read(['aftos,αυτός,"he, she, it; this",,pronoun,,personal-pronoun-3,2,'], ['aftos,αυτός,,nom,sg,m,,,,,,he / this'])
    expect(messages(result).some((message) => message.startsWith('"aftos" (personal-pronoun-3) is missing 29 form(s)'))).toBe(true)
  })

  it('rejects a wrong header', () => {
    const result = readVocabularyData(CHAPTERS, 'id,greek\n', FORMS_HEADER)
    expect(result.issues[0]).toMatchObject({ file: 'words', line: 1 })
  })
})

describe('Greek text', () => {
  it('counts written syllables with digraphs and diaeresis', () => {
    expect(syllableCount('άντρας')).toBe(2)
    expect(syllableCount('παιδί')).toBe(2)
    expect(syllableCount('οικογένεια')).toBe(5)
    expect(syllableCount('ρολόι')).toBe(3)
    expect(syllableCount('και')).toBe(1)
  })

  it('accepts known exceptions', () => {
    expect(accentProblem('ποιος')).toBeUndefined()
    expect(accentProblem('ή')).toBeUndefined()
    expect(accentProblem('του')).toBeUndefined()
    expect(accentProblem('Όχι')).toBeUndefined()
  })

  it('allows a second accent on the last syllable only before an enclitic pronoun', () => {
    expect(accentProblem('συλλυπητήριά', 'μου')).toBeUndefined()
    expect(accentProblem('νούμερό', 'σου')).toBeUndefined()
    expect(accentProblem('συλλυπητήριά')).toBeDefined()
    expect(accentProblem('συλλυπητήριά', 'και')).toBeDefined()
    expect(accentProblem('συλλυπήτηριά', 'μου')).toBeDefined()
    expect(accentProblem('σύλλυπητήριά', 'μου')).toBeDefined()
  })
})

describe('grammar', () => {
  it('derives full-form articles and subject pronouns', () => {
    expect(definiteArticle({ case: 'acc', number: 'sg', gender: 'm' })).toBe('τον')
    expect(definiteArticle({ case: 'acc', number: 'sg', gender: 'f' })).toBe('την')
    expect(definiteArticle({ case: 'voc', number: 'sg', gender: 'm' })).toBeUndefined()
    expect(subjectPronoun({ tense: 'present', person: '2', number: 'pl' })).toBe('εσείς')
    expect(subjectPronoun({ case: 'acc', number: 'sg', emphasis: 'weak' })).toBeUndefined()
  })

  it('builds form IDs from the word ID and grammar', () => {
    expect(formId('filos', { case: 'acc', number: 'pl', gender: 'm' })).toBe('filos:acc.pl.m')
    expect(formId('kai', {})).toBe('kai')
  })
})

describe('published vocabulary', () => {
  it('passes validation', () => {
    const file = (name: string) => readFileSync(resolve(process.cwd(), 'public/vocab', name), 'utf8')
    const result = readVocabularyData(file('chapters.csv'), file('words.csv'), file('forms.csv'))
    expect(result.issues).toEqual([])
  })
})
