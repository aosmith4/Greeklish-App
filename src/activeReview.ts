/**
 * The active review: one engine session, the prompt on screen, and its feedback.
 * This module saves and restores that state. It has no React or DOM dependency.
 * Progress and the saved review are reached through an injected `LearnerStore`, and time through `now`.
 */
import {
  isUsableSession,
  sessionCompatibilityFingerprint,
  type LearnerSettings,
  type SavedFeedback,
  type SavedSession,
  type SavedSessionSelection,
  type SessionResults,
  type AttemptRecord,
  type FormProgress,
} from './localState'
import type { LearnerStore } from './learnerStore'
import { articlesPool, wordFormsLookup } from './articles'
import { formsPool } from './formBuilding'
import { namePool } from './nameTheForm'
import { spellingLookup, spellingPool, type SpellingLookup } from './spelling'
import { accentPool } from './accent'
import { agreementNouns, agreementPool } from './agreement'
import { listeningPool, soundsAlikeLookup } from './listening'
import { createReviewSession, hydrateReviewSession, type RandomSource, type ReviewPrompt, type ReviewSession, type ReviewSessionOptions } from './reviewEngine'
import type { Activity } from './localState'
import type { VocabularyEntry } from './vocabulary'

export type ReviewFeedback = SavedFeedback

export interface ActiveReview {
  readonly sessionId: string
  readonly session: ReviewSession
  readonly prompt: ReviewPrompt
  /** Present when the prompt was answered and the learner has not pressed "Next". */
  readonly feedback?: ReviewFeedback
  readonly selection: SavedSessionSelection
  readonly eligibleEntryIds: readonly string[]
  /** The prompts the review ends after; undefined for no limit. */
  readonly limit?: number
  readonly results: SessionResults
  /** The entries prompts are drawn from, when only some of `eligibleEntryIds` are practised (see `startMissedReview`). */
  readonly queueEntryIds?: readonly string[]
  /**
   * Present while a wrong answer's feedback is shown in this visit: what Count as correct needs to undo the miss.
   * It is not saved, so after a reload the feedback has no Count as correct.
   */
  readonly amendable?: Amendable
}

interface Amendable {
  /** The answer as recorded. */
  readonly record: AttemptRecord
  /** The form's progress just before it was recorded. */
  readonly before: FormProgress | undefined
  /** The review's results just before it was recorded. */
  readonly results: SessionResults
}

const NO_RESULTS: SessionResults = { correct: 0, missed: [] }

/** Prompts answered so far in the review, including the one on screen once it has feedback. */
export function answeredCount(active: ActiveReview): number {
  return active.prompt.attempt - (active.feedback ? 0 : 1)
}

/** True once the last prompt of a review with a limit has been answered: Next then ends it. */
export function isFinished(active: ActiveReview): boolean {
  return active.feedback !== undefined && active.limit !== undefined && answeredCount(active) >= active.limit
}

export interface ReviewContext {
  readonly store: LearnerStore
  /** Injected so tests give fixed timestamps. */
  readonly now?: () => Date
  /** Injected so tests give fixed queues. It is never saved. */
  readonly random?: RandomSource
  readonly createSessionId?: () => string
  /**
   * Told when each save finishes whether progress and the review could be written, so the app can warn when storage
   * fails. Saving happens after the screen has changed: feedback never waits for it.
   */
  readonly onSaved?: (ok: boolean) => void
}

/** The part of the settings a saved review keeps, so it can be restored whatever Study's choices are by then. */
export function selectionOf(settings: LearnerSettings): SavedSessionSelection {
  return {
    selectedChapters: settings.selectedChapters,
    selectedWordTypes: settings.selectedWordTypes,
    challengeLevel: settings.challengeLevel,
    promptDirectionPreference: settings.promptDirectionPreference,
    activity: settings.activity,
  }
}

/**
 * The forms a review of this activity practises, out of the forms the Study choices select. `wordForms` gives
 * every form of a word in the whole vocabulary (see `wordFormsLookup`); Form building needs it to know whether a
 * word has enough different forms. `spellings` finds every entry with a spelling in the whole vocabulary (see
 * `spellingLookup`); Spelling and Accent need it to leave out questions with a second right answer. `allEntries` is
 * the whole vocabulary, where Agreement finds nouns for the chosen chapters' adjectives.
 */
export function activityEntries(
  eligible: readonly VocabularyEntry[],
  settings: Pick<LearnerSettings, 'activity' | 'challengeLevel'> & { readonly selectedChapters?: readonly string[] },
  wordForms: (wordId: string) => readonly VocabularyEntry[],
  spellings: SpellingLookup = spellingLookup(eligible),
  allEntries: readonly VocabularyEntry[] = eligible,
): readonly VocabularyEntry[] {
  if (settings.activity === 'agreement') return agreementPool(eligible, agreementNouns(allEntries, settings.selectedChapters ?? []), wordForms, settings.challengeLevel)
  if (settings.activity === 'articles') return articlesPool(eligible)
  if (settings.activity === 'forms') return formsPool(eligible, wordForms, settings.challengeLevel)
  if (settings.activity === 'name') return namePool(eligible, wordForms)
  if (settings.activity === 'spelling') return spellingPool(eligible, spellings)
  if (settings.activity === 'accent') return accentPool(eligible, spellings)
  if (settings.activity === 'listening') return listeningPool(eligible)
  return eligible
}

/**
 * Engine options for a saved selection. Articles, Name the form, Spelling and Accent are always answered by tapping, and Form
 * building and Agreement always in Greek, whatever the Answer by and Direction settings say: those stay saved for Meaning.
 */
function sessionOptions(eligibleEntries: readonly VocabularyEntry[], selection: SavedSessionSelection, random: RandomSource | undefined, allEntries: readonly VocabularyEntry[]): ReviewSessionOptions {
  const activity: Activity = selection.activity ?? 'recall'
  if (activity === 'articles' || activity === 'name') return { eligibleEntries, challengeLevel: 'multiple-choice', promptDirectionPreference: 'english-to-greek', random, activity, wordForms: wordFormsLookup(allEntries) }
  if (activity === 'spelling' || activity === 'accent') return { eligibleEntries, challengeLevel: 'multiple-choice', promptDirectionPreference: 'english-to-greek', random, activity, spellings: spellingLookup(allEntries) }
  if (activity === 'agreement') return { eligibleEntries, challengeLevel: selection.challengeLevel, promptDirectionPreference: 'english-to-greek', random, activity, wordForms: wordFormsLookup(allEntries), agreementNouns: agreementNouns(allEntries, selection.selectedChapters) }
  if (activity === 'forms') return { eligibleEntries, challengeLevel: selection.challengeLevel, promptDirectionPreference: 'english-to-greek', random, activity, wordForms: wordFormsLookup(allEntries) }
  // Listening is always answered in English; every form of the whole vocabulary that sounds alike counts.
  if (activity === 'listening') return { eligibleEntries, challengeLevel: selection.challengeLevel, promptDirectionPreference: 'greek-to-english', random, activity, soundsAlike: soundsAlikeLookup(allEntries) }
  return { eligibleEntries, challengeLevel: selection.challengeLevel, promptDirectionPreference: selection.promptDirectionPreference, random, activity }
}

/**
 * Starts a new session over `eligible`, the forms of the chosen activity (see `activityEntries`). `allEntries` is
 * the whole vocabulary, which Articles uses to accept every article that fits a spelling, and Form building for
 * wrong choices. `queue`, when given, is the part of `eligible` prompts are drawn from: the forms not set aside
 * (see `queueable`). It replaces the saved session, and keeps settings and progress.
 */
export function startActiveReview(
  eligible: readonly VocabularyEntry[],
  settings: LearnerSettings,
  context: ReviewContext,
  allEntries: readonly VocabularyEntry[] = eligible,
  queue: readonly VocabularyEntry[] = eligible,
): ActiveReview | undefined {
  if (!queue.length) return undefined
  // The length is capped at the forms the review can use, so a small selection is one pass through it.
  const limit = settings.sessionLength ? Math.min(settings.sessionLength, queue.length) : undefined
  return begin(eligible, queue.length < eligible.length ? queue : undefined, selectionOf(settings), limit, context, allEntries)
}

/**
 * Starts a review of only `queue`, one prompt each, like a review of the forms missed in another: Weak words, and
 * the problem words or set-aside forms listed in Statistics. `eligible` still decides wrong choices, hints and
 * accepted answers. Forms of `queue` that are not in `eligible` are left out; returns `undefined` when none is left.
 */
export function startFocusedReview(
  eligible: readonly VocabularyEntry[],
  queue: readonly VocabularyEntry[],
  settings: LearnerSettings,
  context: ReviewContext,
  allEntries: readonly VocabularyEntry[] = eligible,
): ActiveReview | undefined {
  const ids = new Set(eligible.map((entry) => entry.id))
  const kept = queue.filter((entry) => ids.has(entry.id))
  if (!kept.length) return undefined
  return begin(eligible, kept, selectionOf(settings), kept.length, context, allEntries)
}

/**
 * Starts a review of the forms missed in `done`, one prompt each. It keeps `done`'s selection and entries, so wrong
 * choices, hints and accepted answers are exactly those of the review they were missed in. Returns `undefined`
 * when nothing was missed or a missed form is no longer in the vocabulary.
 */
export function startMissedReview(done: ActiveReview, allEntries: readonly VocabularyEntry[], context: ReviewContext): ActiveReview | undefined {
  const byId = new Map(allEntries.map((entry) => [entry.id, entry]))
  const eligible = done.eligibleEntryIds.map((id) => byId.get(id))
  const missed = done.results.missed.map((id) => byId.get(id))
  if (!missed.length || !eligible.every(isEntry) || !missed.every(isEntry)) return undefined
  return begin(eligible, missed, done.selection, missed.length, context, allEntries)
}

const isEntry = (entry: VocabularyEntry | undefined): entry is VocabularyEntry => entry !== undefined

function begin(
  eligible: readonly VocabularyEntry[],
  queue: readonly VocabularyEntry[] | undefined,
  selection: SavedSessionSelection,
  limit: number | undefined,
  context: ReviewContext,
  allEntries: readonly VocabularyEntry[],
): ActiveReview | undefined {
  const session = createReviewSession({ ...sessionOptions(eligible, selection, context.random, allEntries), ...(queue ? { queueEntries: queue } : {}) })
  const first = session.nextPrompt()
  if (first.status !== 'ready') {
    void context.store.clearSession()
    return undefined
  }
  const active: ActiveReview = {
    sessionId: (context.createSessionId ?? defaultSessionId)(),
    session,
    prompt: first.prompt,
    selection,
    eligibleEntryIds: eligible.map((entry) => entry.id),
    ...(limit ? { limit } : {}),
    results: NO_RESULTS,
    ...(queue ? { queueEntryIds: queue.map((entry) => entry.id) } : {}),
  }
  report(context.store.saveSession(snapshotOf(active)), context)
  return active
}

/**
 * Records the learner's answer for the displayed prompt. It does this at most once per prompt:
 * a second call returns the same state without a second progress record or queue change.
 */
export function submitActiveReview(active: ActiveReview, answer: { readonly correct: boolean; readonly selected?: string }, context: ReviewContext): ActiveReview {
  if (active.feedback) return active
  const { prompt } = active
  active.session.recordAnswer(prompt, answer.correct ? 'correct' : 'incorrect')
  const { correct, missed } = active.results
  const results: SessionResults = answer.correct
    ? { correct: correct + 1, missed }
    : { correct, missed: missed.includes(prompt.entry.id) ? missed : [...missed, prompt.entry.id] }
  const feedback = { correct: answer.correct, ...(answer.selected === undefined ? {} : { selected: answer.selected }) }
  const answered: ActiveReview = { ...active, results, feedback }
  const before = context.store.progress.forms[prompt.entry.id]
  const record: AttemptRecord = {
    attemptId: `${active.sessionId}:${prompt.attempt}`,
    sessionId: active.sessionId,
    entryId: prompt.entry.id,
    recordedAt: (context.now ?? (() => new Date()))().toISOString(),
    correct: answer.correct,
    challengeLevel: prompt.challengeLevel,
    direction: prompt.direction,
    source: prompt.source,
    ...(prompt.activity === 'recall' ? {} : { activity: prompt.activity }),
  }
  // The answer and the review that shows it are saved in one transaction: after a reload both are there, or neither.
  const { recorded, saved } = context.store.recordAnswer(record, snapshotOf(answered))
  report(saved, context)
  return !answer.correct && recorded ? { ...answered, amendable: { record, before, results: active.results } } : answered
}

/** True when the prompt on screen was answered wrong and can still be counted as correct. */
export function canCountAsCorrect(active: ActiveReview): boolean {
  return active.amendable !== undefined && active.feedback?.correct === false && !active.feedback.counted
}

/**
 * Count as correct: the wrong answer on screen counts as right first time, as if it had been graded so. The form's
 * progress and schedule, the review's results and the repeat the miss queued are all put as a correct answer
 * leaves them. The feedback keeps the grade and is marked `counted`. Returns `active` unchanged when it cannot.
 */
export function countAsCorrect(active: ActiveReview, context: ReviewContext): ActiveReview {
  const { amendable, feedback } = active
  if (!amendable || !feedback || !canCountAsCorrect(active)) return active
  if (!active.session.amendMiss(active.prompt)) return active
  const counted: ActiveReview = {
    ...active,
    results: { correct: amendable.results.correct + 1, missed: amendable.results.missed },
    feedback: { ...feedback, counted: true },
    amendable: undefined,
  }
  report(context.store.amendAnswer({ ...amendable.record, correct: true }, amendable.before, snapshotOf(counted)), context)
  return counted
}

/** Moves to the next prompt and saves it. Returns `undefined` if no prompt is available. */
export function advanceActiveReview(active: ActiveReview, context: ReviewContext): ActiveReview | undefined {
  const next = active.session.nextPrompt()
  if (next.status !== 'ready') {
    void context.store.clearSession()
    return undefined
  }
  // The same review on its next prompt, without the last prompt's feedback.
  const advanced: ActiveReview = {
    sessionId: active.sessionId,
    session: active.session,
    prompt: next.prompt,
    selection: active.selection,
    eligibleEntryIds: active.eligibleEntryIds,
    ...(active.limit ? { limit: active.limit } : {}),
    results: active.results,
    ...(active.queueEntryIds ? { queueEntryIds: active.queueEntryIds } : {}),
  }
  report(context.store.saveSession(snapshotOf(advanced)), context)
  return advanced
}

/**
 * Restores the saved session, on launch and from Study. The saved session carries its own
 * selection and challenge level, so settings changed since leaving the review do not matter.
 * It is valid only if the session and every entry ID it uses exist in the current vocabulary;
 * otherwise it is discarded. New vocabulary rows never change a restored queue.
 */
export function resumeActiveReview(entries: readonly VocabularyEntry[], context: ReviewContext): ActiveReview | undefined {
  const restored = tryRestore(entries, context)
  if (!restored && context.store.session) void context.store.clearSession()
  return restored
}

/** True when a valid saved session exists. It never changes the saved review. */
export function hasResumableReview(entries: readonly VocabularyEntry[], context: ReviewContext): boolean {
  return tryRestore(entries, context) !== undefined
}

/** The saved session, rebuilt but not resumed, for Study's Resume strip. It never changes the saved review. */
export function resumableReview(entries: readonly VocabularyEntry[], context: ReviewContext): ActiveReview | undefined {
  return tryRestore(entries, context)
}

/** Validates and rebuilds the saved session without changing it. */
function tryRestore(entries: readonly VocabularyEntry[], context: ReviewContext): ActiveReview | undefined {
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const saved = context.store.session
  if (!saved || !isUsableSession(saved, { validEntryIds: new Set(byId.keys()) })) return undefined
  // The saved queue is restored for the saved entry IDs. New CSV rows do not change it.
  const eligible = saved.eligibleEntryIds.map((id) => byId.get(id)).filter(isEntry)
  const queue = saved.queueEntryIds?.map((id) => byId.get(id)).filter(isEntry)
  const restored = eligible.length === saved.eligibleEntryIds.length
    ? hydrateReviewSession({ ...sessionOptions(eligible, saved.selection, context.random, entries), ...(queue ? { queueEntries: queue } : {}) }, saved.queue)
    : undefined
  if (!restored?.currentPrompt || !feedbackMatches(restored.currentPrompt, restored.currentPromptRecorded, saved.feedback)) return undefined
  return {
    sessionId: saved.sessionId,
    session: restored.session,
    prompt: restored.currentPrompt,
    selection: saved.selection,
    eligibleEntryIds: saved.eligibleEntryIds,
    ...(saved.feedback ? { feedback: saved.feedback } : {}),
    // A review saved before reviews had a length has no limit, and its results start now.
    ...(saved.limit ? { limit: saved.limit } : {}),
    results: saved.results ?? NO_RESULTS,
    ...(saved.queueEntryIds ? { queueEntryIds: saved.queueEntryIds } : {}),
  }
}

/** The saved feedback and the queue's recorded flag must agree, and the choice must exist. */
function feedbackMatches(prompt: ReviewPrompt, recorded: boolean, feedback: SavedFeedback | undefined): boolean {
  if (!feedback) return !recorded
  if (!recorded) return false
  if (prompt.activity === 'articles' || prompt.activity === 'spelling' || prompt.activity === 'accent') {
    const button = prompt.answerRows?.flatMap((row) => row.buttons).find((item) => item.value === feedback.selected)
    return button !== undefined && prompt.acceptedAnswers.includes(button.value) === feedback.correct
  }
  if (prompt.activity === 'name') {
    const values = feedback.selected?.split(' ') ?? []
    const groups = prompt.grammarGroups ?? []
    return values.length === groups.length && groups.every((group, index) => group.values.includes(values[index]))
      && prompt.acceptedAnswers.includes(values.join(' ')) === feedback.correct
  }
  if (feedback.selected === undefined) return prompt.challengeLevel !== 'multiple-choice'
  if (prompt.challengeLevel !== 'multiple-choice' || prompt.multipleChoice?.status !== 'available') return false
  const choice = prompt.multipleChoice.choices.find((item) => item.text === feedback.selected)
  return choice !== undefined && choice.isCorrect === feedback.correct
}

/** The review as it is saved. */
function snapshotOf(active: ActiveReview): SavedSession {
  return {
    sessionId: active.sessionId,
    selection: active.selection,
    eligibleEntryIds: active.eligibleEntryIds,
    compatibilityFingerprint: sessionCompatibilityFingerprint(active.eligibleEntryIds, active.selection),
    queue: active.session.snapshot(),
    ...(active.feedback ? { feedback: active.feedback } : {}),
    ...(active.limit ? { limit: active.limit } : {}),
    results: active.results,
    ...(active.queueEntryIds ? { queueEntryIds: active.queueEntryIds } : {}),
  }
}

function report(saved: Promise<boolean>, context: ReviewContext): void {
  void saved.then((ok) => context.onSaved?.(ok))
}

function defaultSessionId(): string {
  const randomUUID = globalThis.crypto?.randomUUID?.bind(globalThis.crypto)
  return randomUUID ? randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
