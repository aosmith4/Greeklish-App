import type { ChallengeLevel, PromptDirectionPreference } from './localState'
import type { VocabularyEntry } from './vocabulary'

/** Injectable so a session and its choices can be reproduced in tests. */
export type RandomSource = () => number

export type ReviewDirection = 'english-to-greek' | 'greek-to-english'
export type AnswerLanguage = 'English' | 'Greek'

export interface ReviewChoice {
  readonly text: string
  readonly isCorrect: boolean
}

export interface MultipleChoiceAvailable {
  readonly status: 'available'
  readonly choices: readonly ReviewChoice[]
}

/** Returned instead of fabricating duplicate or misleading choices. */
export interface MultipleChoiceUnavailable {
  readonly status: 'unavailable'
  readonly reason: 'insufficient-distinct-options'
}

export type MultipleChoiceResult = MultipleChoiceAvailable | MultipleChoiceUnavailable

export interface ReviewPrompt {
  readonly entry: VocabularyEntry
  readonly direction: ReviewDirection
  readonly promptText: string
  readonly requiredAnswerLanguage: AnswerLanguage
  readonly expectedAnswer: string
  readonly challengeLevel: ChallengeLevel
  /** Present only for the Multiple Choice challenge level. */
  readonly multipleChoice?: MultipleChoiceResult
}

export type NextReviewPrompt =
  | { readonly status: 'ready'; readonly prompt: ReviewPrompt }
  | { readonly status: 'unavailable'; readonly reason: 'no-eligible-entries' }

export interface ReviewSessionOptions {
  readonly eligibleEntries: readonly VocabularyEntry[]
  readonly challengeLevel: ChallengeLevel
  readonly promptDirectionPreference: PromptDirectionPreference
  readonly random?: RandomSource
}

export interface ReviewSession {
  /** A randomized, non-repeating rotation for this page session only. */
  readonly rotation: readonly VocabularyEntry[]
  nextPrompt(): NextReviewPrompt
}

/**
 * Makes a Fisher-Yates shuffled copy. It never mutates the caller's collection
 * and deliberately has no persistence or progress-tracking behavior.
 */
export function createReviewRotation(entries: readonly VocabularyEntry[], random: RandomSource = Math.random): readonly VocabularyEntry[] {
  const rotation = [...entries]
  for (let index = rotation.length - 1; index > 0; index -= 1) {
    const chosenIndex = randomIndex(index + 1, random)
    ;[rotation[index], rotation[chosenIndex]] = [rotation[chosenIndex], rotation[index]]
  }
  return rotation
}

/** Creates an in-memory, single-page review session. */
export function createReviewSession(options: ReviewSessionOptions): ReviewSession {
  const random = options.random ?? Math.random
  const rotation = createReviewRotation(options.eligibleEntries, random)
  const directions: ReviewDirection[] = []
  let position = 0

  return {
    rotation,
    nextPrompt: () => {
      const entry = rotation[position]
      if (!entry) return { status: 'unavailable', reason: 'no-eligible-entries' }
      position += 1
      const direction = chooseDirection(options.promptDirectionPreference, directions, random)
      directions.push(direction)
      return {
        status: 'ready',
        prompt: createReviewPrompt(entry, options.eligibleEntries, options.challengeLevel, direction, random),
      }
    },
  }
}

/** Builds one prompt when the caller already knows the concrete direction. */
export function createReviewPrompt(
  entry: VocabularyEntry,
  eligibleEntries: readonly VocabularyEntry[],
  challengeLevel: ChallengeLevel,
  direction: ReviewDirection,
  random: RandomSource = Math.random,
): ReviewPrompt {
  const isEnglishToGreek = direction === 'english-to-greek'
  const promptText = isEnglishToGreek ? entry.English_Form : entry.Greek_Form
  const expectedAnswer = isEnglishToGreek ? entry.Greek_Form : entry.English_Form
  return {
    entry,
    direction,
    promptText,
    requiredAnswerLanguage: isEnglishToGreek ? 'Greek' : 'English',
    expectedAnswer,
    challengeLevel,
    ...(challengeLevel === 'multiple-choice'
      ? { multipleChoice: createMultipleChoiceOptions(entry, eligibleEntries, direction, random) }
      : {}),
  }
}

/**
 * Picks one correct answer and two unique wrong displayed answers. When that is
 * impossible, the explicit unavailable result lets the UI choose a safe fallback.
 */
export function createMultipleChoiceOptions(
  entry: VocabularyEntry,
  eligibleEntries: readonly VocabularyEntry[],
  direction: ReviewDirection,
  random: RandomSource = Math.random,
): MultipleChoiceResult {
  const expectedAnswer = answerForDirection(entry, direction)
  const sameType = uniqueAnswers(eligibleEntries, entry, direction, true)
  // De-duplicate across type groups too: the same displayed translation can
  // legitimately exist on entries with different word types.
  const sameTypeAnswers = new Set(sameType)
  const otherTypes = uniqueAnswers(eligibleEntries, entry, direction, false).filter((answer) => !sameTypeAnswers.has(answer))
  const distractors = [...shuffle(sameType, random), ...shuffle(otherTypes, random)].slice(0, 2)

  if (distractors.length !== 2) return { status: 'unavailable', reason: 'insufficient-distinct-options' }

  return {
    status: 'available',
    choices: shuffle([
      { text: expectedAnswer, isCorrect: true },
      ...distractors.map((text) => ({ text, isCorrect: false })),
    ], random),
  }
}

function chooseDirection(
  preference: PromptDirectionPreference,
  history: readonly ReviewDirection[],
  random: RandomSource,
): ReviewDirection {
  if (preference !== 'random') return preference

  const previous = history.at(-1)
  const beforePrevious = history.at(-2)
  // Random picks are allowed, but a third matching direction is never allowed.
  if (previous && previous === beforePrevious) return oppositeDirection(previous)

  const englishToGreekCount = history.filter((direction) => direction === 'english-to-greek').length
  const greekToEnglishCount = history.length - englishToGreekCount
  // Keep the running difference small so a session stays approximately balanced.
  if (englishToGreekCount - greekToEnglishCount >= 2) return 'greek-to-english'
  if (greekToEnglishCount - englishToGreekCount >= 2) return 'english-to-greek'
  return random() < 0.5 ? 'english-to-greek' : 'greek-to-english'
}

function uniqueAnswers(
  entries: readonly VocabularyEntry[],
  correctEntry: VocabularyEntry,
  direction: ReviewDirection,
  requireSameType: boolean,
): readonly string[] {
  const correctAnswer = answerForDirection(correctEntry, direction)
  const seen = new Set<string>([correctAnswer])
  const answers: string[] = []
  for (const candidate of entries) {
    if ((candidate.Type === correctEntry.Type) !== requireSameType) continue
    const answer = answerForDirection(candidate, direction)
    if (!seen.has(answer)) {
      seen.add(answer)
      answers.push(answer)
    }
  }
  return answers
}

function answerForDirection(entry: VocabularyEntry, direction: ReviewDirection): string {
  return direction === 'english-to-greek' ? entry.Greek_Form : entry.English_Form
}

function shuffle<T>(values: readonly T[], random: RandomSource): T[] {
  const shuffled = [...values]
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const chosenIndex = randomIndex(index + 1, random)
    ;[shuffled[index], shuffled[chosenIndex]] = [shuffled[chosenIndex], shuffled[index]]
  }
  return shuffled
}

function randomIndex(length: number, random: RandomSource): number {
  return Math.min(length - 1, Math.max(0, Math.floor(random() * length)))
}

function oppositeDirection(direction: ReviewDirection): ReviewDirection {
  return direction === 'english-to-greek' ? 'greek-to-english' : 'english-to-greek'
}
