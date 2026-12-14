import { describe, expect, it } from 'vitest'
import { answerVariants, damerauLevenshteinDistance, evaluateAnswer } from './answerMatching'

const evaluate = (expectedAnswer: string, submittedAnswer: string, expectedAnswerLanguage: 'English' | 'Greek', challengeLevel: 'strict-answer' | 'loose-answer' = 'loose-answer') =>
  evaluateAnswer({ challengeLevel, expectedAnswer, submittedAnswer, expectedAnswerLanguage })

describe('answer matching', () => {
  it.each([
    ['case only', 'Καλημέρα', 'καλημέρα', true],
    ['composed and decomposed NFC equivalents', 'ά', 'α\u0301', true],
    ['changed accent', 'ά', 'α', false],
    ['missing punctuation', 'hello!', 'hello', true],
    ['missing Greek question mark', 'πόσων χρονών είσαι;', 'πόσων χρονών είσαι', true],
    ['missing ellipsis', 'πιο... από...', 'πιο από', true],
    ['missing apostrophe', "να 'σαι καλά!", 'να σαι καλά', true],
    ['extra spacing', 'hello world', ' hello  world ', true],
    ['punctuation still separates words', 'καλη μέρα', 'καλη,μέρα', true],
    ['joined words', 'hello world', 'helloworld', false],
    ['changed accent with punctuation', 'πόσων χρονών είσαι;', 'πόσων χρονων είσαι;', false],
    ['changed spelling', 'hello', 'hallo', false],
    ['changed word order', 'good morning', 'morning good', false],
    ['changed word count', 'good morning', 'good', false],
  ])('strict answers: %s', (_name, expected, submitted, correct) => {
    expect(evaluate(expected, submitted, 'Greek', 'strict-answer').correct).toBe(correct)
  })

  it.each([
    ['case and accents', 'καλημέρα', 'ΚΑΛΗΜΕΡΑ', true],
    ['final sigma', 'λόγος', 'λογοσ', true],
    ['i-group single-letter spelling', 'μίλα', 'μήλα', true],
    ['i-group multi-letter spelling', 'είναι', 'ιναι', true],
    ['o group', 'ωρα', 'ορα', true],
    ['e group', 'μέρα', 'μαιρα', true],
    ['punctuation separates words', 'καλη μέρα', 'καλη,μέρα', true],
    ['composed and decomposed input', 'άσπρο', 'α\u0301σπρο', true],
    ['changed consonant', 'γάτα', 'κάτα', false],
    ['changed word order', 'καλη μέρα', 'μέρα καλη', false],
    ['changed word count', 'καλη μέρα', 'καλη', false],
    ['equivalence cannot cross a boundary', 'ειναι', 'ε ιναι', false],
  ])('loose Greek: %s', (_name, expected, submitted, correct) => {
    expect(evaluate(expected, submitted, 'Greek').correct).toBe(correct)
  })

  it.each([
    ['case, punctuation, and whitespace', 'Good morning', '  good,   MORNING! ', true],
    ['insertion', 'house', 'houses', true],
    ['deletion', 'house', 'hose', true],
    ['substitution', 'house', 'mouse', true],
    ['adjacent transposition', 'house', 'huose', true],
    ['more than one edit', 'house', 'mousey', false],
    ['short expected word typo', 'cat', 'cot', false],
    ['synonym', 'happy', 'glad', false],
    ['reordered words', 'good morning', 'morning good', false],
    ['extra word', 'good morning', 'good sunny morning', false],
    ['missing word', 'good morning', 'good', false],
    ['multiword internal typo', 'good morning', 'good mornign', false],
  ])('loose English: %s', (_name, expected, submitted, correct) => {
    expect(evaluate(expected, submitted, 'English').correct).toBe(correct)
  })

  it('returns normalized values and exposes Damerau-Levenshtein edits directly', () => {
    expect(evaluate('Good, morning!', ' good morning ', 'English')).toEqual({
      correct: true,
      challengeLevel: 'loose-answer',
      normalizedExpectedAnswer: 'good morning',
      normalizedSubmittedAnswer: 'good morning',
    })
    expect(damerauLevenshteinDistance('house', 'huose')).toBe(1)
  })
})

describe('answer variants', () => {
  it.each([
    ['commas', 'town, city', ['town, city', 'town', 'city']],
    ['a genitive written once', 'of the town, city', ['of the town, city', 'of the town', 'of the city']],
    ['semicolons and slashed words', 'one; a/an', ['one; a/an', 'one', 'a', 'an']],
    ['" / " between whole answers', "don't / doesn't", ["don't / doesn't", "don't", "doesn't"]],
    ['a slashed subject', 'he/she/it watches', ['he/she/it watches', 'he watches', 'she watches', 'it watches']],
    ['a bracketed comment', 'to be (located)', ['to be (located)', 'to be']],
    ['a comment at the start', '(river) delta', ['(river) delta', 'delta']],
    ['separators inside a comment', 'my condolences! (may you live to remember him/her, always)', ['my condolences! (may you live to remember him/her, always)', 'my condolences!']],
  ])('English: %s', (_, answer, expected) => {
    expect(answerVariants(answer, 'English')).toEqual(expected)
  })

  it('splits only slashed words in Greek, where ";" is the question mark', () => {
    expect(answerVariants('καλώς τον/την/το!', 'Greek')).toEqual(['καλώς τον/την/το!', 'καλώς τον', 'καλώς την', 'καλώς το!'])
    expect(answerVariants('τι κάνεις;', 'Greek')).toEqual(['τι κάνεις;'])
  })
})
