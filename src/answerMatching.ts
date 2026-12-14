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

/**
 * Every way of writing a stored answer that is accepted on its own, the full answer first.
 * - English answers list alternatives separated by commas, semicolons or " / " ("town, city",
 *   "one; a/an", "don't / doesn't"); each part is accepted. A genitive's "of the" applies to every part.
 * - A word with slashes offers one of its choices ("he/she/it watches" accepts "he watches",
 *   "a/an" accepts "a"). This applies to Greek too ("καλώς τον/την/το!").
 * - A bracketed comment may be left out ("to be (located)" accepts "to be").
 * Separators inside brackets are kept, so a comment is never split into parts.
 */
export function answerVariants(answer: string, language: AnswerLanguage): readonly string[] {
  const parts = language === 'English' ? withSharedGenitive(splitOutsideBrackets(answer)) : [answer.trim()]
  const variants = [answer.trim()]
  for (const part of parts) {
    for (const choice of expandSlashChoices(part)) {
      variants.push(choice)
      const withoutComment = choice.replace(/\s*\([^()]*\)\s*/g, ' ').trim()
      if (withoutComment && /\p{L}/u.test(withoutComment)) variants.push(withoutComment)
    }
  }
  return [...new Set(variants.filter(Boolean))]
}

/** A genitive is written once for all its parts ("of the town, city"); each part keeps it ("of the city"). */
function withSharedGenitive(parts: readonly string[]): string[] {
  const genitive = /^of (the )?/i.exec(parts[0] ?? '')?.[0]
  return parts.map((part, index) => (index > 0 && genitive && !/^of\b/i.test(part) ? `${genitive}${part}` : part))
}

/** Splits on commas, semicolons and " / " that are not inside brackets. */
function splitOutsideBrackets(text: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index]
    if (character === '(') depth += 1
    if (character === ')') depth = Math.max(0, depth - 1)
    const slashSeparator = character === '/' && text[index - 1] === ' ' && text[index + 1] === ' '
    if (depth === 0 && (character === ',' || character === ';' || slashSeparator)) {
      parts.push(current)
      current = ''
    } else {
      current += character
    }
  }
  parts.push(current)
  return parts.map((part) => part.trim()).filter(Boolean)
}

/** "he/she/it watches" → "he watches", "she watches", "it watches". A text without such a word is returned as is. */
function expandSlashChoices(text: string): string[] {
  let results = ['']
  let depth = 0
  for (const token of text.split(' ').filter(Boolean)) {
    // Slashes inside a bracketed comment ("(may you live to remember him/her)") are left alone.
    const inComment = depth > 0 || token.includes('(')
    const choices = !inComment && /[^/]\/[^/]/u.test(token) ? token.split('/').filter(Boolean) : [token]
    results = results.flatMap((start) => choices.map((choice) => (start ? `${start} ${choice}` : choice)))
    depth = Math.max(0, depth + (token.match(/\(/g)?.length ?? 0) - (token.match(/\)/g)?.length ?? 0))
  }
  return results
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
