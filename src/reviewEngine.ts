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
  /** Monotonic session-local identifier for this displayed attempt. */
  readonly attempt: number
  /** The normal-cycle in which this entry was drawn. */
  readonly cycle: number
  readonly source: 'normal-cycle' | 'reintroduced'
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

/** The evaluation of one displayed prompt. A reintroduced prompt is a new attempt. */
export type AnswerOutcome = 'correct' | 'incorrect'

export type AnswerRecordResult =
  | { readonly status: 'recorded' }
  | { readonly status: 'ignored'; readonly reason: 'unknown-attempt' | 'already-recorded' }

export interface ScheduledReintroduction {
  readonly entryId: string
  /** The earliest attempt number at which this entry should return. */
  readonly dueAttempt: number
  readonly missStreak: number
}

/** A read-only snapshot for inspecting the UI-independent queue. */
export interface ReviewQueueState {
  readonly cycle: number
  readonly attempts: number
  readonly normalCycle: readonly VocabularyEntry[]
  readonly normalRemaining: readonly VocabularyEntry[]
  readonly pendingReintroductions: readonly ScheduledReintroduction[]
}

export interface ReviewSessionOptions {
  readonly eligibleEntries: readonly VocabularyEntry[]
  readonly challengeLevel: ChallengeLevel
  readonly promptDirectionPreference: PromptDirectionPreference
  readonly random?: RandomSource
}

export interface ReviewSession {
  /** The randomized first normal cycle, retained for backwards-compatible inspection. */
  readonly rotation: readonly VocabularyEntry[]
  nextPrompt(): NextReviewPrompt
  recordAnswer(prompt: ReviewPrompt, outcome: AnswerOutcome): AnswerRecordResult
  getQueueState(): ReviewQueueState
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

/*
 * Miss policy: an initial miss is scheduled after 4–6 intervening prompts.
 * Consecutive misses shorten that target by one prompt (down to one), while a
 * normal prompt is always emitted between due repeats when one is available.
 * If a small selection cannot supply the target delay, the earliest pending
 * repeat is used instead; this keeps every queue state finite and valid.
 */
const INITIAL_REPEAT_DELAY = 4
const MAX_INITIAL_REPEAT_DELAY = 6

/** Creates an unbounded, in-memory review queue with no browser or UI dependencies. */
export function createReviewSession(options: ReviewSessionOptions): ReviewSession {
  const random = options.random ?? Math.random
  let normalCycle = createReviewRotation(options.eligibleEntries, random)
  const rotation = normalCycle
  const directions: ReviewDirection[] = []
  let normalPosition = 0
  let cycle = normalCycle.length > 0 ? 1 : 0
  let attempts = 0
  let normalSinceRepeat = 1
  const pending: Array<ScheduledReintroduction & { readonly entry: VocabularyEntry }> = []
  const missStreaks = new Map<string, number>()
  const recordedAttempts = new Set<number>()
  const displayedEntries = new Map<number, VocabularyEntry>()

  const startNextCycle = () => {
    normalCycle = createReviewRotation(options.eligibleEntries, random)
    normalPosition = 0
    cycle += 1
  }

  const nextPendingIndex = () => pending.findIndex((repeat) => repeat.dueAttempt <= attempts + 1)
  const takePending = (index: number): VocabularyEntry => pending.splice(index, 1)[0].entry

  const getNextEntry = (): { readonly entry: VocabularyEntry; readonly source: ReviewPrompt['source'] } | undefined => {
    if (normalCycle.length === 0) return undefined

    const dueIndex = nextPendingIndex()
    if (dueIndex >= 0 && normalSinceRepeat > 0) return { entry: takePending(dueIndex), source: 'reintroduced' }
    if (normalPosition < normalCycle.length) return { entry: normalCycle[normalPosition++], source: 'normal-cycle' }

    // A short selection cannot provide the requested 4–6 intervening prompts.
    if (pending.length > 0) return { entry: takePending(0), source: 'reintroduced' }

    startNextCycle()
    return { entry: normalCycle[normalPosition++], source: 'normal-cycle' }
  }

  return {
    rotation,
    nextPrompt: () => {
      const queued = getNextEntry()
      if (!queued) return { status: 'unavailable', reason: 'no-eligible-entries' }
      attempts += 1
      const direction = chooseDirection(options.promptDirectionPreference, directions, random)
      directions.push(direction)
      if (queued.source === 'normal-cycle') normalSinceRepeat += 1
      else normalSinceRepeat = 0
      displayedEntries.set(attempts, queued.entry)
      return {
        status: 'ready',
        prompt: {
          ...createReviewPrompt(queued.entry, options.eligibleEntries, options.challengeLevel, direction, random),
          attempt: attempts,
          cycle,
          source: queued.source,
        },
      }
    },
    recordAnswer: (prompt, outcome) => {
      const displayedEntry = displayedEntries.get(prompt.attempt)
      if (!displayedEntry || displayedEntry.id !== prompt.entry.id) return { status: 'ignored', reason: 'unknown-attempt' }
      if (recordedAttempts.has(prompt.attempt)) return { status: 'ignored', reason: 'already-recorded' }
      recordedAttempts.add(prompt.attempt)
      if (outcome === 'correct') {
        missStreaks.delete(prompt.entry.id)
        return { status: 'recorded' }
      }

      const missStreak = (missStreaks.get(prompt.entry.id) ?? 0) + 1
      missStreaks.set(prompt.entry.id, missStreak)
      const initialDelay = INITIAL_REPEAT_DELAY + randomIndex(MAX_INITIAL_REPEAT_DELAY - INITIAL_REPEAT_DELAY + 1, random)
      const repeatDelay = Math.max(1, initialDelay - (missStreak - 1))
      pending.push({
        entry: prompt.entry,
        entryId: prompt.entry.id,
        // A delay of four means four other prompts before this attempt returns.
        dueAttempt: prompt.attempt + repeatDelay + 1,
        missStreak,
      })
      return { status: 'recorded' }
    },
    getQueueState: () => ({
      cycle,
      attempts,
      normalCycle: [...normalCycle],
      normalRemaining: normalCycle.slice(normalPosition),
      pendingReintroductions: pending.map(({ entryId, dueAttempt, missStreak }) => ({ entryId, dueAttempt, missStreak })),
    }),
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
    // Standalone prompt creation is not tied to a queue attempt.
    attempt: 0,
    cycle: 0,
    source: 'normal-cycle',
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
