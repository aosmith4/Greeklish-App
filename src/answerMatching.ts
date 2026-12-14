/** Challenge modes that accept typed answers. Multiple choice is deliberately excluded. */
export type AnswerChallengeLevel = 'strict-answer' | 'loose-answer'

export type AnswerLanguage = 'English' | 'Greek'

export interface AnswerEvaluationInput {
  readonly challengeLevel: AnswerChallengeLevel
  readonly expectedAnswer: string
  readonly submittedAnswer: string
  readonly expectedAnswerLanguage: AnswerLanguage
}

export interface AnswerEvaluationResult {
  readonly correct: boolean
  readonly challengeLevel: AnswerChallengeLevel
  readonly normalizedExpectedAnswer: string
  readonly normalizedSubmittedAnswer: string
}

/**
 * Evaluates a typed answer without depending on UI, storage, or review state.
 * Strict answers fold case and ignore punctuation and spacing after NFC; loose
 * answers use the documented language-specific normalization below.
 */
export function evaluateAnswer(input: AnswerEvaluationInput): AnswerEvaluationResult {
  const normalize = input.challengeLevel === 'strict-answer'
    ? normalizeStrictAnswer
    : input.expectedAnswerLanguage === 'Greek'
      ? normalizeLooseGreekAnswer
      : normalizeLooseEnglishAnswer
  const normalizedExpectedAnswer = normalize(input.expectedAnswer)
  const normalizedSubmittedAnswer = normalize(input.submittedAnswer)

  const correct = input.challengeLevel === 'loose-answer' && input.expectedAnswerLanguage === 'English'
    ? looseEnglishMatches(normalizedExpectedAnswer, normalizedSubmittedAnswer)
    : normalizedExpectedAnswer === normalizedSubmittedAnswer

  return { correct, challengeLevel: input.challengeLevel, normalizedExpectedAnswer, normalizedSubmittedAnswer }
}

/**
 * NFC, case folding and the loose punctuation rule: punctuation (… ? ; ! ' and the
 * like) and extra spaces are ignored, while every accent, letter and word remains significant.
 */
export function normalizeStrictAnswer(answer: string): string {
  return normalizeLooseAnswer(answer)
}

/**
 * Loose punctuation is any Unicode punctuation character. It becomes a space
 * before whitespace is collapsed, so `word,word` has two words rather than a
 * merged `wordword`; punctuation never permits a match across word boundaries.
 */
export function normalizeLooseAnswer(answer: string): string {
  return answer.normalize('NFC').toLowerCase().replace(/\p{P}+/gu, ' ').replace(/\s+/gu, ' ').trim()
}

/**
 * Greek loose matching removes diacritics and treats final sigma as standard
 * sigma. Within each already-separated word, vowel spellings are canonicalized:
 * ι/η/υ/ει/οι/υι, ο/ω, and ε/αι. Multi-character spellings are consumed
 * longest-first and cannot cross a word boundary.
 */
export function normalizeLooseGreekAnswer(answer: string): string {
  return normalizeLooseAnswer(answer).split(' ').filter(Boolean).map(normalizeLooseGreekWord).join(' ')
}

/** English uses only general loose normalization; typo tolerance is applied by the evaluator. */
export function normalizeLooseEnglishAnswer(answer: string): string {
  return normalizeLooseAnswer(answer)
}

function normalizeLooseGreekWord(word: string): string {
  const baseWord = word.normalize('NFD').replace(/\p{M}+/gu, '').normalize('NFC').replace(/ς/gu, 'σ')
  let normalized = ''
  for (let index = 0; index < baseWord.length;) {
    const pair = baseWord.slice(index, index + 2)
    if (pair === 'ει' || pair === 'οι' || pair === 'υι') {
      normalized += 'I'
      index += 2
    } else if (pair === 'αι') {
      normalized += 'E'
      index += 2
    } else {
      const character = baseWord[index]
      normalized += character === 'ι' || character === 'η' || character === 'υ'
        ? 'I'
        : character === 'ο' || character === 'ω'
          ? 'O'
          : character === 'ε'
            ? 'E'
            : character
      index += 1
    }
  }
  return normalized
}

function looseEnglishMatches(expected: string, submitted: string): boolean {
  if (expected === submitted) return true
  const expectedWords = expected ? expected.split(' ') : []
  const submittedWords = submitted ? submitted.split(' ') : []
  // The Damerau-Levenshtein allowance applies only to one expected word of at
  // least five letters; multiword answers remain exact after loose normalization.
  return expectedWords.length === 1
    && submittedWords.length === 1
    && letterCount(expectedWords[0]) >= 5
    && damerauLevenshteinDistance(expectedWords[0], submittedWords[0]) <= 1
}

function letterCount(value: string): number {
  return Array.from(value).filter((character) => /\p{L}/u.test(character)).length
}

/** Standard Damerau-Levenshtein distance, including one adjacent transposition as one edit. */
export function damerauLevenshteinDistance(first: string, second: string): number {
  const rows = first.length + 1
  const columns = second.length + 1
  const distances = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, column) => row === 0 ? column : column === 0 ? row : 0))

  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      const substitutionCost = first[row - 1] === second[column - 1] ? 0 : 1
      distances[row][column] = Math.min(
        distances[row - 1][column] + 1,
        distances[row][column - 1] + 1,
        distances[row - 1][column - 1] + substitutionCost,
      )
      if (row > 1 && column > 1 && first[row - 1] === second[column - 2] && first[row - 2] === second[column - 1]) {
        distances[row][column] = Math.min(distances[row][column], distances[row - 2][column - 2] + 1)
      }
    }
  }
  return distances[rows - 1][columns - 1]
}
