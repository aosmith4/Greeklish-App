/**
 * The active review: one engine session, the prompt on screen, and its feedback.
 * This module saves and restores that state. It has no React or DOM dependency.
 * Storage is always reached through an injected `StorageLike`, and time through `now`.
 */
import {
  LOCAL_STATE_KEYS,
  appendAttemptRecord,
  clearSavedSession,
  loadSavedSession,
  saveSavedSession,
  sessionCompatibilityFingerprint,
  type LearnerSettings,
  type SavedFeedback,
  type SavedSessionSelection,
  type StorageLike,
} from './localState'
import { createReviewSession, hydrateReviewSession, type RandomSource, type ReviewPrompt, type ReviewSession } from './reviewEngine'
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
}

export interface ReviewContext {
  readonly storage?: StorageLike
  /** Injected so tests give fixed timestamps. */
  readonly now?: () => Date
  /** Injected so tests give fixed queues. It is never saved. */
  readonly random?: RandomSource
  readonly createSessionId?: () => string
}

export function selectionOf(settings: LearnerSettings): SavedSessionSelection {
  return {
    selectedChapters: settings.selectedChapters,
    selectedWordTypes: settings.selectedWordTypes,
    challengeLevel: settings.challengeLevel,
    promptDirectionPreference: settings.promptDirectionPreference,
  }
}

/** Starts a new session. It replaces the saved session, and keeps settings and progress. */
export function startActiveReview(eligible: readonly VocabularyEntry[], settings: LearnerSettings, context: ReviewContext): ActiveReview | undefined {
  const selection = selectionOf(settings)
  const session = createReviewSession({ eligibleEntries: eligible, challengeLevel: selection.challengeLevel, promptDirectionPreference: selection.promptDirectionPreference, random: context.random })
  const first = session.nextPrompt()
  if (first.status !== 'ready') {
    clearSavedSession(context.storage)
    return undefined
  }
  const active: ActiveReview = {
    sessionId: (context.createSessionId ?? defaultSessionId)(),
    session,
    prompt: first.prompt,
    selection,
    eligibleEntryIds: eligible.map((entry) => entry.id),
  }
  persist(active, context)
  return active
}

/**
 * Records the learner's answer for the displayed prompt. It does this at most once per prompt:
 * a second call returns the same state without a second progress record or queue change.
 */
export function submitActiveReview(active: ActiveReview, answer: { readonly correct: boolean; readonly selected?: string }, context: ReviewContext): ActiveReview {
  if (active.feedback) return active
  const { prompt } = active
  // Progress is written first. If the app stops before the session is saved, a restored
  // prompt is unanswered, and the duplicate attempt ID stops a second record.
  appendAttemptRecord({
    attemptId: `${active.sessionId}:${prompt.attempt}`,
    sessionId: active.sessionId,
    entryId: prompt.entry.id,
    recordedAt: (context.now ?? (() => new Date()))().toISOString(),
    correct: answer.correct,
    challengeLevel: prompt.challengeLevel,
    direction: prompt.direction,
    source: prompt.source,
  }, context.storage)
  active.session.recordAnswer(prompt, answer.correct ? 'correct' : 'incorrect')
  const answered: ActiveReview = { ...active, feedback: { correct: answer.correct, ...(answer.selected === undefined ? {} : { selected: answer.selected }) } }
  persist(answered, context)
  return answered
}

/** Moves to the next prompt and saves it. Returns `undefined` if no prompt is available. */
export function advanceActiveReview(active: ActiveReview, context: ReviewContext): ActiveReview | undefined {
  const next = active.session.nextPrompt()
  if (next.status !== 'ready') {
    clearSavedSession(context.storage)
    return undefined
  }
  const advanced: ActiveReview = { sessionId: active.sessionId, session: active.session, prompt: next.prompt, selection: active.selection, eligibleEntryIds: active.eligibleEntryIds }
  persist(advanced, context)
  return advanced
}

/** Removes the saved session. Leaving a review does not call this; the session stays resumable. */
export function endActiveReview(context: ReviewContext): void {
  clearSavedSession(context.storage)
}

/**
 * Restores the saved session on launch only if every part is valid and compatible with the
 * current vocabulary and settings. Anything else is discarded, and the caller shows Exercises.
 */
export function restoreActiveReview(entries: readonly VocabularyEntry[], settings: LearnerSettings, context: ReviewContext): ActiveReview | undefined {
  return restoreOrDiscard(entries, selectionOf(settings), context)
}

/**
 * Resumes the saved session from Exercises. The saved session carries its own selection, so
 * settings the learner changed since leaving the review do not matter. Invalid sessions are discarded.
 */
export function resumeActiveReview(entries: readonly VocabularyEntry[], context: ReviewContext): ActiveReview | undefined {
  return restoreOrDiscard(entries, undefined, context)
}

/** True when a valid saved session exists. It reads storage and never changes it. */
export function hasResumableReview(entries: readonly VocabularyEntry[], context: ReviewContext): boolean {
  return tryRestore(entries, undefined, context) !== undefined
}

function restoreOrDiscard(entries: readonly VocabularyEntry[], selection: SavedSessionSelection | undefined, context: ReviewContext): ActiveReview | undefined {
  const restored = tryRestore(entries, selection, context)
  if (!restored && hasSavedRecord(context.storage)) clearSavedSession(context.storage)
  return restored
}

/** Validates and rebuilds the saved session without changing storage. */
function tryRestore(entries: readonly VocabularyEntry[], selection: SavedSessionSelection | undefined, context: ReviewContext): ActiveReview | undefined {
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const saved = loadSavedSession({ validEntryIds: new Set(byId.keys()), ...(selection ? { selection } : {}) }, context.storage)
  if (!saved) return undefined
  // The saved queue is restored for the saved entry IDs. New CSV rows do not change it.
  const eligible = saved.eligibleEntryIds.map((id) => byId.get(id)).filter((entry): entry is VocabularyEntry => entry !== undefined)
  const restored = eligible.length === saved.eligibleEntryIds.length
    ? hydrateReviewSession({ eligibleEntries: eligible, challengeLevel: saved.selection.challengeLevel, promptDirectionPreference: saved.selection.promptDirectionPreference, random: context.random }, saved.queue)
    : undefined
  if (!restored?.currentPrompt || !feedbackMatches(restored.currentPrompt, restored.currentPromptRecorded, saved.feedback)) return undefined
  return {
    sessionId: saved.sessionId,
    session: restored.session,
    prompt: restored.currentPrompt,
    selection: saved.selection,
    eligibleEntryIds: saved.eligibleEntryIds,
    ...(saved.feedback ? { feedback: saved.feedback } : {}),
  }
}

/** The saved feedback and the queue's recorded flag must agree, and the choice must exist. */
function feedbackMatches(prompt: ReviewPrompt, recorded: boolean, feedback: SavedFeedback | undefined): boolean {
  if (!feedback) return !recorded
  if (!recorded) return false
  if (feedback.selected === undefined) return prompt.challengeLevel !== 'multiple-choice'
  if (prompt.challengeLevel !== 'multiple-choice' || prompt.multipleChoice?.status !== 'available') return false
  const choice = prompt.multipleChoice.choices.find((item) => item.text === feedback.selected)
  return choice !== undefined && choice.isCorrect === feedback.correct
}

function persist(active: ActiveReview, context: ReviewContext): boolean {
  return saveSavedSession({
    sessionId: active.sessionId,
    selection: active.selection,
    eligibleEntryIds: active.eligibleEntryIds,
    compatibilityFingerprint: sessionCompatibilityFingerprint(active.eligibleEntryIds, active.selection),
    queue: active.session.snapshot(),
    ...(active.feedback ? { feedback: active.feedback } : {}),
  }, context.storage)
}

function hasSavedRecord(storage: StorageLike | undefined): boolean {
  try { return storage?.getItem(LOCAL_STATE_KEYS.savedSession) != null } catch { return false }
}
function defaultSessionId(): string {
  const randomUUID = globalThis.crypto?.randomUUID?.bind(globalThis.crypto)
  return randomUUID ? randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
