/**
 * Device-local learner state. This deliberately has no dependency on the review
 * algorithm, UI, or statistics calculations so those features can evolve independently.
 */
export const LOCAL_STATE_KEYS = {
  settings: 'greek-learning-app.local-state.settings.v1',
  progress: 'greek-learning-app.local-state.progress.v1',
  savedSession: 'greek-learning-app.local-state.saved-session.v1',
} as const

const SCHEMA_VERSION = 1

export type ChallengeLevel = 'multiple-choice' | 'loose-answer' | 'strict-answer'
export type PromptDirectionPreference = 'english-to-greek' | 'greek-to-english' | 'random'
export type AppearancePreference = 'system' | 'light' | 'dark'

export interface LearnerSettings {
  readonly selectedChapters: readonly string[]
  readonly selectedWordTypes: readonly string[]
  readonly challengeLevel: ChallengeLevel
  readonly promptDirectionPreference: PromptDirectionPreference
  readonly appearancePreference: AppearancePreference
}

export const defaultLearnerSettings: LearnerSettings = {
  selectedChapters: [],
  selectedWordTypes: [],
  challengeLevel: 'multiple-choice',
  promptDirectionPreference: 'random',
  appearancePreference: 'system',
}

export interface LastReviewedMetadata {
  /** ISO-8601 UTC timestamp of the most recent first attempt. */
  readonly reviewedAt: string
}

export interface EntryProgress {
  readonly entryId: string
  readonly attempts: number
  readonly correctFirstAttempts: number
  readonly incorrectFirstAttempts: number
  readonly lastReviewed?: LastReviewedMetadata
}

export type ProgressByEntryId = Readonly<Record<string, EntryProgress>>

export interface SavedSessionSelection {
  readonly selectedChapters: readonly string[]
  readonly selectedWordTypes: readonly string[]
  readonly challengeLevel: ChallengeLevel
  readonly promptDirectionPreference: PromptDirectionPreference
}

export interface SavedSession {
  readonly eligibleEntryIds: readonly string[]
  /** May contain repeated IDs once a future review algorithm reintroduces entries. */
  readonly queueOrder: readonly string[]
  readonly currentPosition: number
  readonly selection: SavedSessionSelection
  /** Deterministic marker for the eligible entries and selection used to create this snapshot. */
  readonly compatibilityFingerprint: string
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

interface VersionedRecord<T> {
  readonly version: number
  readonly value: T
}

export interface SessionCompatibility {
  readonly validEntryIds?: ReadonlySet<string>
  readonly selection?: SavedSessionSelection
}

export function saveSettings(settings: LearnerSettings, storage = getBrowserStorage()): boolean {
  return isSettings(settings) && writeRecord(LOCAL_STATE_KEYS.settings, settings, storage)
}

export function loadSettings(storage = getBrowserStorage()): LearnerSettings {
  const value = readRecord(LOCAL_STATE_KEYS.settings, isSettings, storage)
  return value ?? defaultLearnerSettings
}

export function saveProgress(progress: ProgressByEntryId, storage = getBrowserStorage()): boolean {
  return isProgress(progress) && writeRecord(LOCAL_STATE_KEYS.progress, progress, storage)
}

export function loadProgress(storage = getBrowserStorage()): ProgressByEntryId {
  return readRecord(LOCAL_STATE_KEYS.progress, isProgress, storage) ?? {}
}

/** Returns only records that correspond to entries in the current vocabulary dataset. */
export function reconcileProgress(progress: ProgressByEntryId, validEntryIds: ReadonlySet<string>): ProgressByEntryId {
  return Object.fromEntries(Object.entries(progress).filter(([entryId]) => validEntryIds.has(entryId)))
}

/** Removes performance history only; settings, snapshots, and vocabulary cache are untouched. */
export function resetProgress(storage = getBrowserStorage()): boolean {
  if (!storage) return false
  try {
    storage.removeItem(LOCAL_STATE_KEYS.progress)
    return true
  } catch {
    return false
  }
}

export function saveSavedSession(session: SavedSession, storage = getBrowserStorage()): boolean {
  return isSavedSession(session) && writeRecord(LOCAL_STATE_KEYS.savedSession, session, storage)
}

export function loadSavedSession(compatibility: SessionCompatibility = {}, storage = getBrowserStorage()): SavedSession | undefined {
  const session = readRecord(LOCAL_STATE_KEYS.savedSession, isSavedSession, storage)
  if (!session || !isCompatibleSession(session, compatibility)) return undefined
  return session
}

/** Produces a stable, non-cryptographic compatibility marker for local session restoration. */
export function sessionCompatibilityFingerprint(entryIds: readonly string[], selection: SavedSessionSelection): string {
  const canonical = JSON.stringify({
    entryIds: [...entryIds].sort(),
    selectedChapters: [...selection.selectedChapters].sort(),
    selectedWordTypes: [...selection.selectedWordTypes].sort(),
    challengeLevel: selection.challengeLevel,
    promptDirectionPreference: selection.promptDirectionPreference,
  })
  let hash = 2166136261
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `v1-${(hash >>> 0).toString(16)}`
}

function writeRecord<T>(key: string, value: T, storage: StorageLike | undefined): boolean {
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify({ version: SCHEMA_VERSION, value } satisfies VersionedRecord<T>))
    return true
  } catch {
    return false
  }
}

function readRecord<T>(key: string, validate: (value: unknown) => value is T, storage: StorageLike | undefined): T | undefined {
  if (!storage) return undefined
  try {
    const serialized = storage.getItem(key)
    if (!serialized) return undefined
    const record: unknown = JSON.parse(serialized)
    if (!record || typeof record !== 'object') return undefined
    const { version, value } = record as Partial<VersionedRecord<unknown>>
    // Version 0 was never written by this app, but treating it as a validated payload
    // makes future migrations explicit and avoids accepting unknown schema versions.
    if (version === 0) return validate(value) ? value : undefined
    return version === SCHEMA_VERSION && validate(value) ? value : undefined
  } catch {
    return undefined
  }
}

function isSettings(value: unknown): value is LearnerSettings {
  if (!isRecord(value)) return false
  return isStringArray(value.selectedChapters)
    && isStringArray(value.selectedWordTypes)
    && isOneOf(value.challengeLevel, ['multiple-choice', 'loose-answer', 'strict-answer'])
    && isOneOf(value.promptDirectionPreference, ['english-to-greek', 'greek-to-english', 'random'])
    && isOneOf(value.appearancePreference, ['system', 'light', 'dark'])
}

function isProgress(value: unknown): value is ProgressByEntryId {
  return isRecord(value) && Object.entries(value).every(([entryId, record]) => isEntryProgress(record, entryId))
}

function isEntryProgress(value: unknown, entryId: string): value is EntryProgress {
  if (!isRecord(value) || value.entryId !== entryId || !isNonEmptyString(entryId)) return false
  if (!isSafeCounter(value.attempts) || !isSafeCounter(value.correctFirstAttempts) || !isSafeCounter(value.incorrectFirstAttempts)) return false
  if (value.attempts !== value.correctFirstAttempts + value.incorrectFirstAttempts) return false
  return value.lastReviewed === undefined || (isRecord(value.lastReviewed) && isUtcTimestamp(value.lastReviewed.reviewedAt))
}

function isSavedSession(value: unknown): value is SavedSession {
  if (!isRecord(value) || !isStringArray(value.eligibleEntryIds) || !isStringArray(value.queueOrder) || !isSafeCounter(value.currentPosition) || !isSessionSelection(value.selection) || typeof value.compatibilityFingerprint !== 'string') return false
  if (new Set(value.eligibleEntryIds).size !== value.eligibleEntryIds.length || value.currentPosition > value.queueOrder.length) return false
  const eligible = new Set(value.eligibleEntryIds)
  if (!value.queueOrder.every((entryId) => eligible.has(entryId))) return false
  return value.compatibilityFingerprint === sessionCompatibilityFingerprint(value.eligibleEntryIds, value.selection)
}

function isCompatibleSession(session: SavedSession, compatibility: SessionCompatibility): boolean {
  if (compatibility.validEntryIds && !session.eligibleEntryIds.every((entryId) => compatibility.validEntryIds?.has(entryId))) return false
  return !compatibility.selection || sameSelection(session.selection, compatibility.selection)
}

function isSessionSelection(value: unknown): value is SavedSessionSelection {
  return isRecord(value)
    && isStringArray(value.selectedChapters)
    && isStringArray(value.selectedWordTypes)
    && isOneOf(value.challengeLevel, ['multiple-choice', 'loose-answer', 'strict-answer'])
    && isOneOf(value.promptDirectionPreference, ['english-to-greek', 'greek-to-english', 'random'])
}

function sameSelection(first: SavedSessionSelection, second: SavedSessionSelection): boolean {
  return sessionCompatibilityFingerprint([], first) === sessionCompatibilityFingerprint([], second)
}

function getBrowserStorage(): StorageLike | undefined {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage } catch { return undefined }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every(isNonEmptyString)
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0
}

function isSafeCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

function isUtcTimestamp(value: unknown): value is string {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/i.test(value)
    && !Number.isNaN(Date.parse(value))
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}
