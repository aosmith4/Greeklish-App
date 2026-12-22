/**
 * The review engine: queues the forms of a review, brings missed ones back, builds each activity's prompts and wrong
 * choices, and saves and restores a session. Which forms and answers an activity allows is in its own module
 * (src/articles.ts, src/spelling.ts …). No React, DOM or storage.
 */
import { answerVariants, normalizeLooseAnswer } from './answerMatching'
import { answerRowsFor, readingsFor, type AnswerButtonRow, type Reading } from './articles'
import { acceptedFormAnswers, dictionaryPrompt, distractorTiers, formAnswer } from './formBuilding'
import { groupsFor, namedReadings, type GroupChoice } from './nameTheForm'
import { answerRowFor, labelOf, spellingGaps, spellingLookup, type Gap, type SpellingLookup } from './spelling'
import { accentTargets, syllableRow, type AccentTarget } from './accent'
import { acceptedPhrases, agreementDistractorTiers, agreementLabel, agreementPromptText, phrase, type AgreementNouns } from './agreement'
import { soundsAlikeLookup, spokenText, type SoundsAlike } from './listening'
import type { Activity, ChallengeLevel, PromptDirectionPreference } from './localState'
import { formLabel } from './vocab/hints'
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
  /** Every answer marked correct: the expected answer, its parts and alternative spellings, and same-meaning words. */
  readonly acceptedAnswers: readonly string[]
  /** For feedback: other accepted answers worth showing (alternative spellings and same-meaning words), not mere parts of the expected answer. */
  readonly alsoAccepted: readonly string[]
  /** Grammar label for the form, e.g. "acc. pl.". Absent for a dictionary form that needs none. */
  readonly hint?: string
  /**
   * True when the prompt cannot be answered without the hint: another eligible form has the same
   * prompt and a different answer. The hint is then always shown, whatever the learner's setting.
   */
  readonly hintRequired: boolean
  readonly challengeLevel: ChallengeLevel
  /** Present only with Choices, in the activities that have Answer by. */
  readonly multipleChoice?: MultipleChoiceResult
  readonly activity: Activity
  /** Articles, Spelling and Accent: the fixed buttons, in rows. Any button whose value is in `acceptedAnswers` is correct. */
  readonly answerRows?: readonly AnswerButtonRow[]
  /** Articles and Name the form: every reading of the shown spelling, the shown form first, for feedback. */
  readonly readings?: readonly Reading[]
  /** Name the form only: the grammar groups to pick from. An answer is one value per group, joined by spaces. */
  readonly grammarGroups?: readonly GroupChoice[]
  /** Agreement only: the noun form the adjective form (`entry`) goes with. */
  readonly partner?: VocabularyEntry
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
  /**
   * The entries prompts are drawn from, when that is only some of `eligibleEntries` (the forms missed in a review).
   * `eligibleEntries` still decide wrong choices, hints, accepted answers and answer buttons, so practising the
   * missed forms grades them exactly as the review they were missed in. Defaults to `eligibleEntries`.
   */
  readonly queueEntries?: readonly VocabularyEntry[]
  readonly challengeLevel: ChallengeLevel
  readonly promptDirectionPreference: PromptDirectionPreference
  readonly random?: RandomSource
  /** Defaults to recall. */
  readonly activity?: Activity
  /**
   * Every form of a word in the whole vocabulary, so Articles accepts each article that fits a spelling even
   * when the Study choices leave that form out, and Form building offers any other form as a wrong choice.
   * Defaults to the word's forms among `eligibleEntries`.
   */
  readonly wordForms?: (wordId: string) => readonly VocabularyEntry[]
  /**
   * Every entry in the whole vocabulary with a given spelling, so Spelling never leaves a gap that another option
   * could fill with a right answer, and Accent never asks a word another syllable could rightly carry. Defaults to
   * `eligibleEntries`.
   */
  readonly spellings?: SpellingLookup
  /** Agreement: the nouns an adjective form can go with. Defaults to the nouns among `eligibleEntries`. */
  readonly agreementNouns?: AgreementNouns
  /**
   * Listening: every form in the whole vocabulary that sounds like a given one, whose meanings are all right. Defaults
   * to the forms among `eligibleEntries`.
   */
  readonly soundsAlike?: SoundsAlike
}

export interface ReviewSession {
  /** The randomized first normal cycle. Nothing in the app reads it; it is here to inspect. */
  readonly rotation: readonly VocabularyEntry[]
  nextPrompt(): NextReviewPrompt
  recordAnswer(prompt: ReviewPrompt, outcome: AnswerOutcome): AnswerRecordResult
  /**
   * Counts the miss recorded for `prompt`, the prompt on screen, as correct (Count as correct): the repeat it
   * scheduled is dropped and its miss streak cleared, as a correct answer would have left them. False when `prompt`
   * is not the current prompt or no repeat is waiting for it.
   */
  amendMiss(prompt: ReviewPrompt): boolean
  getQueueState(): ReviewQueueState
  /** Returns plain JSON-safe data that `hydrateReviewSession` can restore exactly. */
  snapshot(): ReviewSessionSnapshot
}

/** The format of a saved session. Raise it when the format changes, and keep reading the versions below. */
export const REVIEW_SNAPSHOT_VERSION = 4
/** Version 2 stored the cycle as entry IDs; it is still read, so a review saved before an update can resume. */
const LEGACY_SNAPSHOT_VERSION = 2
/** Version 3 had no activity; it is read as recall. */
const PRE_ACTIVITY_SNAPSHOT_VERSION = 3

/** Compact record of past directions. It holds all the data that direction balancing uses. */
export interface DirectionSummary {
  /** The last two directions, oldest first. */
  readonly recent: readonly ReviewDirection[]
  readonly englishToGreek: number
  readonly greekToEnglish: number
}

/** A displayed prompt stored as an entry ID plus every value that the learner saw. */
export interface SerializedReviewPrompt {
  readonly entryId: string
  readonly attempt: number
  readonly cycle: number
  readonly source: ReviewPrompt['source']
  readonly direction: ReviewDirection
  readonly promptText: string
  readonly requiredAnswerLanguage: AnswerLanguage
  readonly expectedAnswer: string
  readonly challengeLevel: ChallengeLevel
  readonly multipleChoice?: MultipleChoiceResult
}

export interface ReviewSessionSnapshot {
  readonly version: typeof REVIEW_SNAPSHOT_VERSION
  readonly activity: Activity
  readonly cycle: number
  readonly attempts: number
  readonly normalSinceRepeat: number
  readonly normalPosition: number
  /**
   * The current cycle's order, as positions in the eligible entries passed to the session. The caller saves
   * those entry IDs once, so the cycle does not repeat them (version 2 stored `normalCycleIds` instead).
   */
  readonly normalCycle: readonly number[]
  readonly directions: DirectionSummary
  readonly pending: readonly ScheduledReintroduction[]
  readonly missStreaks: readonly { readonly entryId: string; readonly streak: number }[]
  /** The most recently displayed prompt. Absent before the first prompt. */
  readonly currentPrompt?: SerializedReviewPrompt
  /** True when an answer was already recorded for `currentPrompt`. */
  readonly currentPromptRecorded: boolean
}

export interface HydratedReviewSession {
  readonly session: ReviewSession
  readonly currentPrompt?: ReviewPrompt
  readonly currentPromptRecorded: boolean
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

/** The entries a session draws prompts from. */
const queueOf = (options: ReviewSessionOptions) => options.queueEntries ?? options.eligibleEntries

/** Creates an unbounded, in-memory review queue with no browser or UI dependencies. */
export function createReviewSession(options: ReviewSessionOptions): ReviewSession {
  const random = options.random ?? Math.random
  const normalCycle = createReviewRotation(queueOf(options), random)
  return buildSession(options, {
    normalCycle,
    rotation: normalCycle,
    normalPosition: 0,
    cycle: normalCycle.length > 0 ? 1 : 0,
    attempts: 0,
    normalSinceRepeat: 1,
    directions: { recent: [], englishToGreek: 0, greekToEnglish: 0 },
    pending: [],
    missStreaks: new Map(),
    recordedAttempts: new Set(),
    displayedEntries: new Map(),
  })
}

interface SessionState {
  normalCycle: readonly VocabularyEntry[]
  readonly rotation: readonly VocabularyEntry[]
  normalPosition: number
  cycle: number
  attempts: number
  normalSinceRepeat: number
  directions: DirectionSummary
  pending: Array<ScheduledReintroduction & { readonly entry: VocabularyEntry }>
  missStreaks: Map<string, number>
  recordedAttempts: Set<number>
  displayedEntries: Map<number, VocabularyEntry>
  currentPrompt?: ReviewPrompt
}

function buildSession(options: ReviewSessionOptions, state: SessionState): ReviewSession {
  const random = options.random ?? Math.random
  const { pending, missStreaks, recordedAttempts, displayedEntries } = state
  const positionOf = new Map(queueOf(options).map((entry, index) => [entry.id, index]))

  const startNextCycle = () => {
    state.normalCycle = createReviewRotation(queueOf(options), random)
    state.normalPosition = 0
    state.cycle += 1
  }

  const nextPendingIndex = () => pending.findIndex((repeat) => repeat.dueAttempt <= state.attempts + 1)
  const takePending = (index: number): VocabularyEntry => pending.splice(index, 1)[0].entry

  const getNextEntry = (): { readonly entry: VocabularyEntry; readonly source: ReviewPrompt['source'] } | undefined => {
    if (state.normalCycle.length === 0) return undefined

    const dueIndex = nextPendingIndex()
    if (dueIndex >= 0 && state.normalSinceRepeat > 0) return { entry: takePending(dueIndex), source: 'reintroduced' }
    if (state.normalPosition < state.normalCycle.length) return { entry: state.normalCycle[state.normalPosition++], source: 'normal-cycle' }

    // A short selection cannot provide the requested 4–6 intervening prompts.
    if (pending.length > 0) return { entry: takePending(0), source: 'reintroduced' }

    startNextCycle()
    return { entry: state.normalCycle[state.normalPosition++], source: 'normal-cycle' }
  }

  return {
    rotation: state.rotation,
    nextPrompt: () => {
      const queued = getNextEntry()
      if (!queued) return { status: 'unavailable', reason: 'no-eligible-entries' }
      state.attempts += 1
      const activity = options.activity ?? 'recall'
      // Listening is always answered in English. Other activities are always answered in Greek or by tapping; they
      // are recorded like a to-Greek prompt.
      const direction = activity === 'recall' ? chooseDirection(options.promptDirectionPreference, state.directions, random)
        : activity === 'listening' ? 'greek-to-english' : 'english-to-greek'
      state.directions = addDirection(state.directions, direction)
      if (queued.source === 'normal-cycle') state.normalSinceRepeat += 1
      else state.normalSinceRepeat = 0
      displayedEntries.set(state.attempts, queued.entry)
      const prompt: ReviewPrompt = {
        ...(activity === 'articles'
          ? createArticlesPrompt(queued.entry, options)
          : activity === 'forms'
            ? createFormsPrompt(queued.entry, options, random)
            : activity === 'name'
              ? createNamePrompt(queued.entry, options)
              : activity === 'spelling'
                ? createSpellingPrompt(queued.entry, options, random)
                : activity === 'accent'
                  ? createAccentPrompt(queued.entry, options, random)
                  : activity === 'agreement'
                    ? createAgreementPrompt(queued.entry, options, random)
                    : activity === 'listening'
                      ? createListeningPrompt(queued.entry, options, options.challengeLevel, random)
                      : createReviewPrompt(queued.entry, options.eligibleEntries, options.challengeLevel, direction, random)),
        attempt: state.attempts,
        cycle: state.cycle,
        source: queued.source,
      }
      state.currentPrompt = prompt
      return { status: 'ready', prompt }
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
    amendMiss: (prompt) => {
      if (state.currentPrompt?.attempt !== prompt.attempt || !recordedAttempts.has(prompt.attempt)) return false
      // The repeat this miss scheduled: the latest for the form, due after this attempt.
      let index = -1
      pending.forEach((repeat, i) => { if (repeat.entryId === prompt.entry.id && repeat.dueAttempt > prompt.attempt) index = i })
      if (index < 0) return false
      pending.splice(index, 1)
      missStreaks.delete(prompt.entry.id)
      return true
    },
    getQueueState: () => ({
      cycle: state.cycle,
      attempts: state.attempts,
      normalCycle: [...state.normalCycle],
      normalRemaining: state.normalCycle.slice(state.normalPosition),
      pendingReintroductions: pending.map(({ entryId, dueAttempt, missStreak }) => ({ entryId, dueAttempt, missStreak })),
    }),
    snapshot: () => ({
      version: REVIEW_SNAPSHOT_VERSION,
      activity: options.activity ?? 'recall',
      cycle: state.cycle,
      attempts: state.attempts,
      normalSinceRepeat: state.normalSinceRepeat,
      normalPosition: state.normalPosition,
      normalCycle: state.normalCycle.map((entry) => positionOf.get(entry.id) as number),
      directions: { ...state.directions, recent: [...state.directions.recent] },
      pending: pending.map(({ entryId, dueAttempt, missStreak }) => ({ entryId, dueAttempt, missStreak })),
      missStreaks: [...missStreaks].map(([entryId, streak]) => ({ entryId, streak })),
      ...(state.currentPrompt ? { currentPrompt: serializePrompt(state.currentPrompt) } : {}),
      currentPromptRecorded: state.currentPrompt ? recordedAttempts.has(state.currentPrompt.attempt) : false,
    }),
  }
}

function serializePrompt(prompt: ReviewPrompt): SerializedReviewPrompt {
  return {
    entryId: prompt.entry.id,
    attempt: prompt.attempt,
    cycle: prompt.cycle,
    source: prompt.source,
    direction: prompt.direction,
    promptText: prompt.promptText,
    requiredAnswerLanguage: prompt.requiredAnswerLanguage,
    expectedAnswer: prompt.expectedAnswer,
    challengeLevel: prompt.challengeLevel,
    ...(prompt.multipleChoice ? { multipleChoice: JSON.parse(JSON.stringify(prompt.multipleChoice)) as MultipleChoiceResult } : {}),
  }
}

/**
 * Restores a session from untrusted data. It returns `undefined` for any value that is
 * malformed, obsolete, or inconsistent with the eligible entries and options. It never
 * throws, rolls the random source, or rebuilds the saved prompt.
 */
export function hydrateReviewSession(options: ReviewSessionOptions, value: unknown): HydratedReviewSession | undefined {
  try {
    return hydrate(options, value)
  } catch {
    return undefined
  }
}

function hydrate(options: ReviewSessionOptions, value: unknown): HydratedReviewSession | undefined {
  if (!isRecord(value) || ![REVIEW_SNAPSHOT_VERSION, PRE_ACTIVITY_SNAPSHOT_VERSION, LEGACY_SNAPSHOT_VERSION].includes(value.version as number)) return undefined
  const activity = value.version === REVIEW_SNAPSHOT_VERSION ? value.activity : 'recall'
  if (activity !== (options.activity ?? 'recall')) return undefined
  // The queue, its pending repeats and the prompt on screen are all drawn from the queue's entries.
  const queue = queueOf(options)
  const byId = new Map(queue.map((entry) => [entry.id, entry]))
  if (byId.size !== queue.length) return undefined

  const { cycle, attempts, normalSinceRepeat, normalPosition } = value
  if (![cycle, attempts, normalSinceRepeat, normalPosition].every(isCount)) return undefined
  if (typeof value.currentPromptRecorded !== 'boolean') return undefined

  const cycleIds = value.version === LEGACY_SNAPSHOT_VERSION ? value.normalCycleIds : readCyclePositions(value.normalCycle, queue)
  if (!Array.isArray(cycleIds) || !cycleIds.every((id) => typeof id === 'string')) return undefined
  // The saved normal cycle must be a permutation of exactly the queue's entries.
  if (cycleIds.length !== byId.size || new Set(cycleIds).size !== byId.size || !cycleIds.every((id) => byId.has(id))) return undefined
  if ((normalPosition as number) > cycleIds.length) return undefined
  if (cycleIds.length > 0 ? (cycle as number) < 1 : cycle !== 0) return undefined

  const directions = readDirectionSummary(value.directions, attempts as number)
  if (!directions) return undefined

  if (!Array.isArray(value.pending)) return undefined
  const pending: SessionState['pending'] = []
  for (const item of value.pending) {
    if (!isRecord(item) || typeof item.entryId !== 'string' || !isCount(item.dueAttempt) || !isCount(item.missStreak) || item.missStreak < 1) return undefined
    const entry = byId.get(item.entryId)
    if (!entry) return undefined
    pending.push({ entry, entryId: item.entryId, dueAttempt: item.dueAttempt, missStreak: item.missStreak })
  }

  if (!Array.isArray(value.missStreaks)) return undefined
  const missStreaks = new Map<string, number>()
  for (const item of value.missStreaks) {
    if (!isRecord(item) || typeof item.entryId !== 'string' || !byId.has(item.entryId) || !isCount(item.streak) || item.streak < 1 || missStreaks.has(item.entryId)) return undefined
    missStreaks.set(item.entryId, item.streak)
  }

  let currentPrompt: ReviewPrompt | undefined
  if (value.currentPrompt === undefined) {
    if (attempts !== 0 || value.currentPromptRecorded) return undefined
  } else {
    if (attempts === 0) return undefined
    currentPrompt = readPrompt(options, byId, value.currentPrompt, attempts as number)
    if (!currentPrompt) return undefined
  }

  const state: SessionState = {
    normalCycle: cycleIds.map((id) => byId.get(id) as VocabularyEntry),
    rotation: [],
    normalPosition: normalPosition as number,
    cycle: cycle as number,
    attempts: attempts as number,
    normalSinceRepeat: normalSinceRepeat as number,
    directions,
    pending,
    missStreaks,
    recordedAttempts: new Set(currentPrompt && value.currentPromptRecorded ? [currentPrompt.attempt] : []),
    displayedEntries: new Map(currentPrompt ? [[currentPrompt.attempt, currentPrompt.entry]] : []),
    ...(currentPrompt ? { currentPrompt } : {}),
  }
  return { session: buildSession(options, state), currentPrompt, currentPromptRecorded: value.currentPromptRecorded }
}

/** Turns saved positions back into entry IDs; anything that is not a valid position makes the snapshot invalid. */
function readCyclePositions(value: unknown, eligibleEntries: readonly VocabularyEntry[]): readonly string[] | undefined {
  if (!Array.isArray(value)) return undefined
  const ids: string[] = []
  for (const position of value) {
    if (!isCount(position) || position >= eligibleEntries.length) return undefined
    ids.push(eligibleEntries[position].id)
  }
  return ids
}

function readDirectionSummary(value: unknown, attempts: number): DirectionSummary | undefined {
  if (!isRecord(value) || !Array.isArray(value.recent) || !value.recent.every(isDirection)) return undefined
  const { englishToGreek, greekToEnglish } = value
  if (!isCount(englishToGreek) || !isCount(greekToEnglish)) return undefined
  const total = englishToGreek + greekToEnglish
  if (total !== attempts || value.recent.length !== Math.min(2, total)) return undefined
  return { recent: [...value.recent] as ReviewDirection[], englishToGreek, greekToEnglish }
}

function readPrompt(
  options: ReviewSessionOptions,
  byId: ReadonlyMap<string, VocabularyEntry>,
  value: unknown,
  attempts: number,
): ReviewPrompt | undefined {
  if (!isRecord(value) || typeof value.entryId !== 'string') return undefined
  const entry = byId.get(value.entryId)
  if (!entry || value.attempt !== attempts || !isCount(value.cycle) || value.cycle < 1) return undefined
  if (value.source !== 'normal-cycle' && value.source !== 'reintroduced') return undefined
  if (!isDirection(value.direction)) return undefined
  if (options.activity === 'articles') return readFixedPrompt(createArticlesPrompt(entry, options), value, attempts)
  if (options.activity === 'name') return readFixedPrompt(createNamePrompt(entry, options), value, attempts)
  if (options.activity === 'forms') return readFormsPrompt(options, entry, value, attempts)
  if (options.activity === 'spelling') return readSpellingPrompt(options, entry, value, attempts)
  if (options.activity === 'accent') return readAccentPrompt(options, entry, value, attempts)
  if (options.activity === 'agreement') return readAgreementPrompt(options, entry, value, attempts)
  if (options.activity === 'listening') return readListeningPrompt(options, entry, value, attempts)
  if (options.promptDirectionPreference !== 'random' && value.direction !== options.promptDirectionPreference) return undefined
  if (value.challengeLevel !== options.challengeLevel) return undefined

  // Derive the fixed text from the entry. A saved prompt that disagrees is corrupt.
  // Choices are checked separately below, so build the prompt without them.
  const expected = createReviewPrompt(entry, options.eligibleEntries, 'loose-answer', value.direction)
  if (value.promptText !== expected.promptText || value.expectedAnswer !== expected.expectedAnswer || value.requiredAnswerLanguage !== expected.requiredAnswerLanguage) return undefined

  const multipleChoice = readMultipleChoice(value.multipleChoice, options.challengeLevel, expected.expectedAnswer)
  if (multipleChoice === null) return undefined
  return {
    entry,
    attempt: attempts,
    cycle: value.cycle,
    source: value.source,
    direction: value.direction,
    promptText: expected.promptText,
    requiredAnswerLanguage: expected.requiredAnswerLanguage,
    expectedAnswer: expected.expectedAnswer,
    acceptedAnswers: expected.acceptedAnswers,
    alsoAccepted: expected.alsoAccepted,
    ...(expected.hint ? { hint: expected.hint } : {}),
    hintRequired: expected.hintRequired,
    challengeLevel: options.challengeLevel,
    ...(multipleChoice ? { multipleChoice } : {}),
    activity: 'recall',
  }
}

/** A Listening prompt is rebuilt from its entry, without choices; its saved choices are checked like Meaning's. */
function readListeningPrompt(options: ReviewSessionOptions, entry: VocabularyEntry, value: Record<string, unknown>, attempts: number): ReviewPrompt | undefined {
  if (value.direction !== 'greek-to-english' || value.challengeLevel !== options.challengeLevel) return undefined
  const expected = createListeningPrompt(entry, options, 'loose-answer')
  if (value.promptText !== expected.promptText || value.expectedAnswer !== expected.expectedAnswer || value.requiredAnswerLanguage !== expected.requiredAnswerLanguage) return undefined
  const multipleChoice = readMultipleChoice(value.multipleChoice, options.challengeLevel, expected.expectedAnswer)
  if (multipleChoice === null) return undefined
  // A saved wrong choice that now sounds like the answer would be right: the review is no longer valid.
  if (multipleChoice?.status === 'available' && multipleChoice.choices.some((choice) => !choice.isCorrect && expected.acceptedAnswers.includes(choice.text))) return undefined
  return {
    ...expected,
    attempt: attempts,
    cycle: value.cycle as number,
    source: value.source as ReviewPrompt['source'],
    challengeLevel: options.challengeLevel,
    ...(multipleChoice ? { multipleChoice } : {}),
  }
}

/**
 * An Articles or Name the form prompt is rebuilt from its entry; the saved values must agree with it, and it has no
 * choices to restore.
 */
function readFixedPrompt(expected: ReviewPrompt, value: Record<string, unknown>, attempts: number): ReviewPrompt | undefined {
  if (value.direction !== expected.direction || value.challengeLevel !== expected.challengeLevel || value.multipleChoice !== undefined) return undefined
  if (value.promptText !== expected.promptText || value.expectedAnswer !== expected.expectedAnswer || value.requiredAnswerLanguage !== expected.requiredAnswerLanguage) return undefined
  return { ...expected, attempt: attempts, cycle: value.cycle as number, source: value.source as ReviewPrompt['source'] }
}

/**
 * A Spelling prompt is rebuilt from its entry and the gap its saved text shows ("κ_λός"), which must still be one of
 * the entry's gaps; its saved values must agree with the rebuilt prompt.
 */
function readSpellingPrompt(options: ReviewSessionOptions, entry: VocabularyEntry, value: Record<string, unknown>, attempts: number): ReviewPrompt | undefined {
  const gap = spellingGaps(entry, spellingsOf(options)).find((candidate) => candidate.display === value.promptText)
  return gap && readFixedPrompt(spellingPromptFor(entry, gap), value, attempts)
}

/** An Accent prompt is rebuilt like a Spelling one, from the word its saved text shows unaccented. */
function readAccentPrompt(options: ReviewSessionOptions, entry: VocabularyEntry, value: Record<string, unknown>, attempts: number): ReviewPrompt | undefined {
  const target = accentTargets(entry, spellingsOf(options)).find((candidate) => candidate.display === value.promptText)
  return target && readFixedPrompt(accentPromptFor(entry, target), value, attempts)
}

/**
 * An Agreement prompt is rebuilt from its adjective form and the noun its saved text and answer show; saved choices
 * must be the expected phrase and two phrases with other forms of the adjective that are not accepted.
 */
function readAgreementPrompt(options: ReviewSessionOptions, entry: VocabularyEntry, value: Record<string, unknown>, attempts: number): ReviewPrompt | undefined {
  const noun = nounsOf(entry, options).find((candidate) => agreementPromptText(wordFormsOf(entry, options), candidate, wordFormsOf(candidate, options)) === value.promptText
    && phrase(entry, candidate) === value.expectedAnswer)
  if (!noun || value.direction !== 'english-to-greek' || value.challengeLevel !== options.challengeLevel || value.requiredAnswerLanguage !== 'Greek') return undefined
  const expected = agreementPromptFor(entry, noun, { ...options, challengeLevel: 'loose-answer' }, Math.random)
  const multipleChoice = readMultipleChoice(value.multipleChoice, options.challengeLevel, expected.expectedAnswer)
  if (multipleChoice === null) return undefined
  if (multipleChoice?.status === 'available') {
    const wrong = new Set(agreementDistractorTiers(entry, noun, wordFormsOf(entry, options)).flat())
    if (!multipleChoice.choices.every((choice) => choice.isCorrect || wrong.has(choice.text))) return undefined
  }
  return {
    ...expected,
    attempt: attempts,
    cycle: value.cycle as number,
    source: value.source as ReviewPrompt['source'],
    challengeLevel: options.challengeLevel,
    ...(multipleChoice ? { multipleChoice } : {}),
  }
}

/**
 * A Form building prompt is rebuilt from its entry, and the saved values must agree with it. Saved choices must be
 * the expected answer and two of the word's other forms that are not accepted, so a corrupt choice is never shown.
 */
function readFormsPrompt(options: ReviewSessionOptions, entry: VocabularyEntry, value: Record<string, unknown>, attempts: number): ReviewPrompt | undefined {
  const expected = createFormsPrompt(entry, { ...options, challengeLevel: 'loose-answer' })
  if (value.direction !== expected.direction || value.challengeLevel !== options.challengeLevel) return undefined
  if (value.promptText !== expected.promptText || value.expectedAnswer !== expected.expectedAnswer || value.requiredAnswerLanguage !== expected.requiredAnswerLanguage) return undefined
  const multipleChoice = readMultipleChoice(value.multipleChoice, options.challengeLevel, expected.expectedAnswer)
  if (multipleChoice === null) return undefined
  if (multipleChoice?.status === 'available') {
    const wrong = new Set(distractorTiers(entry, wordFormsOf(entry, options)).flat())
    if (!multipleChoice.choices.every((choice) => choice.isCorrect || wrong.has(choice.text))) return undefined
  }
  return {
    ...expected,
    attempt: attempts,
    cycle: value.cycle as number,
    source: value.source as ReviewPrompt['source'],
    challengeLevel: options.challengeLevel,
    ...(multipleChoice ? { multipleChoice } : {}),
  }
}

/** Returns `undefined` when no choices are expected and `null` when the data is invalid. */
function readMultipleChoice(value: unknown, level: ChallengeLevel, expectedAnswer: string): MultipleChoiceResult | undefined | null {
  if (level !== 'multiple-choice') return value === undefined ? undefined : null
  if (!isRecord(value)) return null
  if (value.status === 'unavailable') return value.reason === 'insufficient-distinct-options' ? { status: 'unavailable', reason: 'insufficient-distinct-options' } : null
  if (value.status !== 'available' || !Array.isArray(value.choices) || value.choices.length !== 3) return null
  const choices: ReviewChoice[] = []
  for (const choice of value.choices) {
    if (!isRecord(choice) || typeof choice.text !== 'string' || typeof choice.isCorrect !== 'boolean') return null
    choices.push({ text: choice.text, isCorrect: choice.isCorrect })
  }
  const correct = choices.filter((choice) => choice.isCorrect)
  if (new Set(choices.map((choice) => choice.text)).size !== 3 || correct.length !== 1 || correct[0].text !== expectedAnswer) return null
  return { status: 'available', choices }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
const isDirection = (value: unknown): value is ReviewDirection => value === 'english-to-greek' || value === 'greek-to-english'

/** Builds one prompt when the caller already knows the concrete direction. */
export function createReviewPrompt(
  entry: VocabularyEntry,
  eligibleEntries: readonly VocabularyEntry[],
  challengeLevel: ChallengeLevel,
  direction: ReviewDirection,
  random: RandomSource = Math.random,
): ReviewPrompt {
  const isEnglishToGreek = direction === 'english-to-greek'
  const promptText = promptTextFor(entry, direction)
  const expectedAnswer = answerForDirection(entry, direction)
  const synonyms = sameMeaningEntries(entry, eligibleEntries, direction)
  const acceptedAnswers = [...new Set([...acceptedAnswersFor(entry, direction), ...synonyms.flatMap((other) => acceptedAnswersFor(other, direction))])]
  const alsoAccepted = [...new Set([...(isEnglishToGreek ? entry.alt : []), ...synonyms.map((other) => answerForDirection(other, direction))])]
    .filter((answer) => answer !== expectedAnswer)
  const hintRequired = isAmbiguous(entry, eligibleEntries, direction, acceptedAnswers)
  const label = formLabel(entry.features, entry.pos)
  const hint = label && (!entry.isDictionaryForm || hintRequired) ? label : undefined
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
    acceptedAnswers,
    alsoAccepted,
    ...(hint ? { hint } : {}),
    hintRequired: hintRequired && hint !== undefined,
    challengeLevel,
    ...(challengeLevel === 'multiple-choice'
      ? { multipleChoice: createMultipleChoiceOptions(entry, eligibleEntries, direction, random, acceptedAnswers) }
      : {}),
    activity: 'recall',
  }
}

/**
 * A Listening prompt: the form is spoken, not shown (`promptText` is what is spoken), and its meaning is given in
 * English, graded as Meaning grades Greek to English. Every meaning of every form in the vocabulary that sounds the
 * same is right, and none of them is a wrong choice. It has no grammar hint: the ear has to tell the form.
 */
export function createListeningPrompt(
  entry: VocabularyEntry,
  options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'soundsAlike'>,
  challengeLevel: ChallengeLevel,
  random: RandomSource = Math.random,
): ReviewPrompt {
  const direction: ReviewDirection = 'greek-to-english'
  const alike = (options.soundsAlike ?? soundsAlikeLookup(options.eligibleEntries))(entry)
  const expectedAnswer = entry.english
  const acceptedAnswers = [...new Set([...acceptedAnswersFor(entry, direction), ...alike.flatMap((other) => acceptedAnswersFor(other, direction))])]
  const alsoAccepted = [...new Set(alike.map((other) => other.english))].filter((answer) => answer !== expectedAnswer)
  return {
    entry,
    attempt: 0,
    cycle: 0,
    source: 'normal-cycle',
    direction,
    promptText: spokenText(entry),
    requiredAnswerLanguage: 'English',
    expectedAnswer,
    acceptedAnswers,
    alsoAccepted,
    hintRequired: false,
    challengeLevel,
    ...(challengeLevel === 'multiple-choice'
      ? { multipleChoice: createMultipleChoiceOptions(entry, options.eligibleEntries, direction, random, acceptedAnswers) }
      : {}),
    activity: 'listening',
  }
}

/**
 * An Articles prompt: the form alone, answered by tapping its article or pronoun. It has no hint, because the
 * form is the clue, and every article that fits the spelling is accepted (see `readingsFor`). It uses no
 * randomness, so a restored prompt is rebuilt exactly.
 */
export function createArticlesPrompt(entry: VocabularyEntry, options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'wordForms'>): ReviewPrompt {
  const forms = wordFormsOf(entry, options)
  const readings = readingsFor(entry, forms)
  const acceptedAnswers = [...new Set(readings.map((reading) => reading.answer))]
  return {
    entry,
    attempt: 0,
    cycle: 0,
    source: 'normal-cycle',
    direction: 'english-to-greek',
    promptText: entry.greek,
    requiredAnswerLanguage: 'Greek',
    expectedAnswer: acceptedAnswers[0] ?? '',
    acceptedAnswers,
    alsoAccepted: acceptedAnswers.slice(1),
    hintRequired: false,
    challengeLevel: 'multiple-choice',
    activity: 'articles',
    answerRows: answerRowsFor(entry, options.eligibleEntries),
    readings,
  }
}

/**
 * A Name the form prompt: the form alone, and the grammar groups that vary between the word's forms. Every reading
 * of the spelling is accepted (καλές: fem. nom. pl. or fem. acc. pl.). It uses no randomness, so a restored
 * prompt is rebuilt exactly.
 */
export function createNamePrompt(entry: VocabularyEntry, options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'wordForms'>): ReviewPrompt {
  const forms = wordFormsOf(entry, options)
  const readings = namedReadings(entry, forms)
  const acceptedAnswers = readings.map((reading) => reading.answer)
  return {
    entry,
    attempt: 0,
    cycle: 0,
    source: 'normal-cycle',
    direction: 'english-to-greek',
    promptText: entry.greek,
    requiredAnswerLanguage: 'Greek',
    expectedAnswer: acceptedAnswers[0] ?? '',
    acceptedAnswers,
    alsoAccepted: acceptedAnswers.slice(1),
    hintRequired: false,
    challengeLevel: 'multiple-choice',
    activity: 'name',
    grammarGroups: groupsFor(forms),
    readings: readings.map(({ answer, label }) => ({ answer, phrase: entry.greek, label })),
  }
}

/**
 * A Spelling prompt: the form with one vowel sound left out ("κ_λός"), answered by tapping the letters that fill it.
 * The gap is drawn at random from the form's gaps (`spellingGaps`), where exactly one option is right. The meaning
 * is shown, and the grammar label for forms other than the dictionary form, because they decide the ending.
 */
export function createSpellingPrompt(
  entry: VocabularyEntry,
  options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'spellings'>,
  random: RandomSource = Math.random,
): ReviewPrompt {
  const gaps = spellingGaps(entry, spellingsOf(options))
  // `spellingPool` keeps only forms with a gap; a form without one shows no buttons rather than a wrong question.
  return spellingPromptFor(entry, gaps[randomIndex(gaps.length, random)])
}

function spellingPromptFor(entry: VocabularyEntry, gap: Gap | undefined): ReviewPrompt {
  const hint = labelOf(entry)
  return {
    entry,
    attempt: 0,
    cycle: 0,
    source: 'normal-cycle',
    direction: 'english-to-greek',
    promptText: gap?.display ?? entry.greek,
    requiredAnswerLanguage: 'Greek',
    expectedAnswer: gap?.answer ?? '',
    acceptedAnswers: gap ? [gap.answer] : [],
    alsoAccepted: [],
    ...(hint ? { hint } : {}),
    hintRequired: hint !== '',
    challengeLevel: 'multiple-choice',
    activity: 'spelling',
    answerRows: gap ? [answerRowFor(gap)] : [],
  }
}

/**
 * An Accent prompt: the form with one word's accent removed ("εταιρεια", or "τεχνική εταιρεια" in a phrase), answered
 * by tapping the stressed syllable. The word is drawn at random from the form's words that can be asked
 * (`accentTargets`), where exactly one syllable is right. The meaning is shown, and the grammar label for forms other
 * than the dictionary form, because the stress can move between forms (γυναίκα, γυναικών).
 */
export function createAccentPrompt(
  entry: VocabularyEntry,
  options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'spellings'>,
  random: RandomSource = Math.random,
): ReviewPrompt {
  const targets = accentTargets(entry, spellingsOf(options))
  // `accentPool` keeps only forms with a word to ask; a form without one shows no buttons rather than a wrong question.
  return accentPromptFor(entry, targets[randomIndex(targets.length, random)])
}

function accentPromptFor(entry: VocabularyEntry, target: AccentTarget | undefined): ReviewPrompt {
  const hint = labelOf(entry)
  const answer = target ? String(target.answer) : ''
  return {
    entry,
    attempt: 0,
    cycle: 0,
    source: 'normal-cycle',
    direction: 'english-to-greek',
    promptText: target?.display ?? entry.greek,
    requiredAnswerLanguage: 'Greek',
    expectedAnswer: answer,
    acceptedAnswers: target ? [answer] : [],
    alsoAccepted: [],
    ...(hint ? { hint } : {}),
    hintRequired: hint !== '',
    challengeLevel: 'multiple-choice',
    activity: 'accent',
    answerRows: target ? [syllableRow(target)] : [],
  }
}

/**
 * An Agreement prompt: an adjective, a noun and a case and number ("καλός + η γυναίκα", "acc. sg."), answered with
 * the phrase: την καλή γυναίκα. The noun is drawn at random from those with the adjective form's gender, case and
 * number (`agreementNouns`). Choices are the phrase and two with other forms of the adjective, the closest in grammar
 * first.
 */
export function createAgreementPrompt(
  entry: VocabularyEntry,
  options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'wordForms' | 'challengeLevel' | 'agreementNouns'>,
  random: RandomSource = Math.random,
): ReviewPrompt {
  const nouns = nounsOf(entry, options)
  return agreementPromptFor(entry, nouns[randomIndex(nouns.length, random)], options, random)
}

function agreementPromptFor(
  entry: VocabularyEntry,
  noun: VocabularyEntry | undefined,
  options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'wordForms' | 'challengeLevel'>,
  random: RandomSource,
): ReviewPrompt {
  const base = {
    entry,
    attempt: 0,
    cycle: 0,
    source: 'normal-cycle' as const,
    direction: 'english-to-greek' as const,
    requiredAnswerLanguage: 'Greek' as const,
    challengeLevel: options.challengeLevel,
    activity: 'agreement' as const,
  }
  // `agreementPool` keeps only adjective forms with a noun; without one the prompt has no answer rather than a wrong one.
  if (!noun) return { ...base, promptText: entry.greek, expectedAnswer: '', acceptedAnswers: [], alsoAccepted: [], hintRequired: false }
  const adjectiveForms = wordFormsOf(entry, options)
  const acceptedAnswers = acceptedPhrases(entry, noun)
  const [expectedAnswer] = acceptedAnswers
  return {
    ...base,
    promptText: agreementPromptText(adjectiveForms, noun, wordFormsOf(noun, options)),
    expectedAnswer,
    acceptedAnswers,
    alsoAccepted: acceptedAnswers.slice(1),
    hint: agreementLabel(noun),
    hintRequired: true,
    ...(options.challengeLevel === 'multiple-choice' ? { multipleChoice: formChoices(expectedAnswer, agreementDistractorTiers(entry, noun, adjectiveForms), random) } : {}),
    partner: noun,
  }
}

function nounsOf(entry: VocabularyEntry, options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'agreementNouns'>): readonly VocabularyEntry[] {
  return options.agreementNouns?.(entry) ?? options.eligibleEntries.filter((other) => other.pos === 'noun'
    && other.features.gender === entry.features.gender && other.features.case === entry.features.case && other.features.number === entry.features.number)
}

function spellingsOf(options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'spellings'>): SpellingLookup {
  return options.spellings ?? spellingLookup(options.eligibleEntries)
}

/** Every form of the entry's word, from the whole vocabulary when the session has it. */
function wordFormsOf(entry: VocabularyEntry, options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'wordForms'>): readonly VocabularyEntry[] {
  return options.wordForms?.(entry.wordId) ?? options.eligibleEntries.filter((other) => other.wordId === entry.wordId)
}

/**
 * A Form building prompt: the dictionary form ("ο φίλος") and the grammar label of the form to give ("acc. pl."),
 * which is always shown because it is the question. Choices are the answer and two other forms of the word, the
 * closest in grammar first; when the word has too few, the result is unavailable (`formsPool` avoids that).
 */
export function createFormsPrompt(
  entry: VocabularyEntry,
  options: Pick<ReviewSessionOptions, 'eligibleEntries' | 'wordForms' | 'challengeLevel'>,
  random: RandomSource = Math.random,
): ReviewPrompt {
  const forms = wordFormsOf(entry, options)
  const acceptedAnswers = acceptedFormAnswers(entry)
  const expectedAnswer = formAnswer(entry)
  const hint = formLabel(entry.features, entry.pos)
  return {
    entry,
    attempt: 0,
    cycle: 0,
    source: 'normal-cycle',
    direction: 'english-to-greek',
    promptText: dictionaryPrompt(entry, forms),
    requiredAnswerLanguage: 'Greek',
    expectedAnswer,
    acceptedAnswers,
    // Alternative spellings are worth showing; the optional pronoun or article is not.
    alsoAccepted: entry.alt.map((greek) => formAnswer(entry, greek)),
    ...(hint ? { hint } : {}),
    hintRequired: hint !== '',
    challengeLevel: options.challengeLevel,
    ...(options.challengeLevel === 'multiple-choice' ? { multipleChoice: formChoices(expectedAnswer, distractorTiers(entry, forms), random) } : {}),
    activity: 'forms',
  }
}

function formChoices(expectedAnswer: string, tiers: readonly (readonly string[])[], random: RandomSource): MultipleChoiceResult {
  const distractors = tiers.flatMap((tier) => shuffle(tier, random)).slice(0, 2)
  if (distractors.length !== 2) return { status: 'unavailable', reason: 'insufficient-distinct-options' }
  return {
    status: 'available',
    choices: shuffle([{ text: expectedAnswer, isCorrect: true }, ...distractors.map((text) => ({ text, isCorrect: false }))], random),
  }
}

/**
 * English prompts carry the word's note ("friend (male)") so two words with one English meaning stay distinct.
 * Greek noun prompts carry the article ("η ηθοποιός", "του φίλου"), which shows the gender and the case.
 */
export function promptTextFor(entry: VocabularyEntry, direction: ReviewDirection): string {
  if (direction === 'greek-to-english') return spokenText(entry)
  return entry.englishNote ? `${entry.english} (${entry.englishNote})` : entry.english
}

/** The entry's own accepted answers: the stored answer, its parts (see `answerVariants`) and alternative spellings. */
export function acceptedAnswersFor(entry: VocabularyEntry, direction: ReviewDirection): readonly string[] {
  const answers = direction === 'english-to-greek'
    ? [entry.greek, ...entry.alt].flatMap((answer) => answerVariants(answer, 'Greek'))
    : answerVariants(entry.english, 'English')
  return [...new Set(answers.filter(Boolean))]
}

/**
 * Forms of other words that show the same prompt and that the hint cannot tell apart, such as two words that
 * both mean "until". Their answers are correct too, so they are accepted and never offered as wrong choices.
 * Forms of the same word are told apart by the hint ("friends" nom. pl. φίλοι, acc. pl. φίλους), so they are not.
 */
function sameMeaningEntries(entry: VocabularyEntry, eligibleEntries: readonly VocabularyEntry[], direction: ReviewDirection): readonly VocabularyEntry[] {
  const prompt = promptTextFor(entry, direction)
  const label = formLabel(entry.features, entry.pos)
  return eligibleEntries.filter((other) => other.wordId !== entry.wordId
    && promptTextFor(other, direction) === prompt
    && ((other.isDictionaryForm && entry.isDictionaryForm) || formLabel(other.features, other.pos) === label))
}

/** True when another eligible form shows the same prompt but expects an answer that is not accepted. */
function isAmbiguous(entry: VocabularyEntry, eligibleEntries: readonly VocabularyEntry[], direction: ReviewDirection, acceptedAnswers: readonly string[]): boolean {
  const prompt = promptTextFor(entry, direction)
  const accepted = new Set(acceptedAnswers.map(normalizeLooseAnswer))
  return eligibleEntries.some((other) => other.id !== entry.id
    && promptTextFor(other, direction) === prompt
    && !accepted.has(normalizeLooseAnswer(answerForDirection(other, direction))))
}

/**
 * Picks one correct answer and two unique wrong displayed answers, so that choosing tests the meaning.
 * Other words of the same part of speech with the same grammar label come first ("of the friends" is
 * offered beside "of the beers", not beside "friends"), then other words of the same part of speech,
 * then the rest. Forms of the prompt's own word come last: the article and grammar label would give
 * them away, so they are used only when nothing else is left. An option that would also be accepted
 * for this prompt, whole or in one of its parts ("they know / get to know" beside "they know"), is
 * never offered. When that leaves too few options, the explicit unavailable result lets the UI choose
 * a safe fallback.
 */
export function createMultipleChoiceOptions(
  entry: VocabularyEntry,
  eligibleEntries: readonly VocabularyEntry[],
  direction: ReviewDirection,
  random: RandomSource = Math.random,
  acceptedAnswers: readonly string[] = acceptedAnswersFor(entry, direction),
): MultipleChoiceResult {
  const expectedAnswer = answerForDirection(entry, direction)
  const seen = new Set(acceptedAnswers.map(normalizeLooseAnswer))
  const label = formLabel(entry.features, entry.pos)
  // Each distinct displayed answer goes in the best tier any of its forms reaches: "squares" is both the nom. and
  // the acc. pl. of a word, and must count as acc. pl. for an acc. pl. prompt, whichever form comes first.
  const best = new Map<string, { answer: string; tier: number }>()
  for (const candidate of eligibleEntries) {
    const answer = answerForDirection(candidate, direction)
    const key = normalizeLooseAnswer(answer)
    // "they know / get to know" (γνωρίζουν) also reads "they know", the answer for ξέρουν, so it is not wrong there.
    if (seen.has(key) || englishPartsOf(candidate, direction).some((part) => seen.has(part))) continue
    const tier = candidate.wordId === entry.wordId ? 3
      : candidate.pos !== entry.pos ? 2
        : formLabel(candidate.features, candidate.pos) === label ? 0 : 1
    const known = best.get(key)
    if (!known || tier < known.tier) best.set(key, { answer, tier })
  }
  const tiers: string[][] = [[], [], [], []]
  for (const { answer, tier } of best.values()) tiers[tier].push(answer)
  const distractors = tiers.flatMap((tier) => shuffle(tier, random)).slice(0, 2)

  if (distractors.length !== 2) return { status: 'unavailable', reason: 'insufficient-distinct-options' }

  return {
    status: 'available',
    choices: shuffle([
      { text: expectedAnswer, isCorrect: true },
      ...distractors.map((text) => ({ text, isCorrect: false })),
    ], random),
  }
}

function addDirection(summary: DirectionSummary, direction: ReviewDirection): DirectionSummary {
  return {
    recent: [...summary.recent, direction].slice(-2),
    englishToGreek: summary.englishToGreek + (direction === 'english-to-greek' ? 1 : 0),
    greekToEnglish: summary.greekToEnglish + (direction === 'greek-to-english' ? 1 : 0),
  }
}

function chooseDirection(
  preference: PromptDirectionPreference,
  history: DirectionSummary,
  random: RandomSource,
): ReviewDirection {
  if (preference !== 'random') return preference

  const previous = history.recent.at(-1)
  const beforePrevious = history.recent.at(-2)
  // Random picks are allowed, but a third matching direction is never allowed.
  if (previous && previous === beforePrevious) return oppositeDirection(previous)

  // Keep the running difference small so a session stays approximately balanced.
  if (history.englishToGreek - history.greekToEnglish >= 2) return 'greek-to-english'
  if (history.greekToEnglish - history.englishToGreek >= 2) return 'english-to-greek'
  return random() < 0.5 ? 'english-to-greek' : 'greek-to-english'
}

/** The parts of each entry's English answer ("they know / get to know": "they know", "get to know"), normalized. */
const englishParts = new WeakMap<VocabularyEntry, readonly string[]>()

/**
 * The parts an English answer would be accepted as, kept per entry because a review of every chapter looks at every
 * other form for each prompt. A Greek answer has no parts.
 */
function englishPartsOf(entry: VocabularyEntry, direction: ReviewDirection): readonly string[] {
  if (direction === 'english-to-greek') return []
  let parts = englishParts.get(entry)
  if (!parts) {
    parts = answerVariants(entry.english, 'English').map(normalizeLooseAnswer)
    englishParts.set(entry, parts)
  }
  return parts
}

function answerForDirection(entry: VocabularyEntry, direction: ReviewDirection): string {
  return direction === 'english-to-greek' ? entry.greek : entry.english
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
