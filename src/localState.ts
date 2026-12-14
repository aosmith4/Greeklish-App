/**
 * Device-local learner state. This deliberately has no dependency on the review
 * algorithm, UI, or statistics calculations so those features can evolve independently.
 */
import { FEATURE_VALUES } from './vocab/grammar'

export const LOCAL_STATE_KEYS = {
  settings: 'greek-learning-app.local-state.settings.v1',
  progress: 'greek-learning-app.local-state.progress.v1',
  savedSession: 'greek-learning-app.local-state.saved-session.v1',
} as const

/**
 * Each stored record has its own schema version. Version 2 of progress and saved sessions
 * replaced the earlier per-entry totals and index-based queue. The app never wrote those
 * shapes, so a record with any other version is ignored and later overwritten.
 * Version 3 of progress keeps running totals per form; a version 2 answer log is converted once.
 */
const SCHEMA_VERSIONS = { settings: 1, progress: 3, savedSession: 2 } as const
const ANSWER_LOG_VERSION = 2

export type ChallengeLevel = 'multiple-choice' | 'loose-answer' | 'strict-answer'
export type PromptDirectionPreference = 'english-to-greek' | 'greek-to-english' | 'random'
export type AppearancePreference = 'system' | 'light' | 'dark'
/** Which forms of each word are practised (see docs/vocabulary-model.md, Practice selection). */
export type FormsPreset = 'dictionary' | 'common' | 'all' | 'custom'
/** Grammar groups the Custom forms preset can narrow. */
export const CUSTOM_FORM_FEATURES = ['case', 'number', 'gender', 'tense', 'person', 'emphasis'] as const
export type CustomFormFeature = (typeof CUSTOM_FORM_FEATURES)[number]
/** Chosen values per group; a missing or empty group allows every value. */
export type CustomForms = { readonly [F in CustomFormFeature]?: readonly string[] }
/** Colour palette; each has a light and a dark version. */
export type PalettePreference = 'blue' | 'sand'
/** Whether grammar hints are shown up front or on tap. A prompt that needs its hint always shows it. */
export type HintPreference = 'always' | 'tap'
/**
 * What a review practises (see docs/exercise-types-plan.md): `recall` is the meaning of a form in the other
 * language; `articles` is the article that goes with a noun form, or the subject pronoun of a verb form;
 * `forms` is building a form from the dictionary form and a grammar label;
 * `name` is the reverse, naming the grammar of a form; `spelling` is the letters of one vowel sound in a form;
 * `accent` is the stressed syllable of a form; `agreement` is an article, adjective and noun phrase in a case and number.
 */
export type Activity = 'recall' | 'articles' | 'forms' | 'name' | 'spelling' | 'accent' | 'agreement'
export const ACTIVITIES: readonly Activity[] = ['recall', 'articles', 'forms', 'name', 'spelling', 'accent', 'agreement']

/** Prompts in a review: it ends after this many answers and shows what was missed. 0 means no limit. */
export const SESSION_LENGTHS = [10, 20, 50, 0] as const
export type SessionLength = (typeof SESSION_LENGTHS)[number]

/** Activities answered by Choices, Typing or Exact typing; the others are always answered by tapping. */
export const usesAnswerBy = (activity: Activity) => activity === 'recall' || activity === 'forms' || activity === 'agreement'

/**
 * Forms presets an activity cannot use, so Study turns them off: Form building never asks for the dictionary form
 * (its prompt shows it), and Name the form leaves it out (its grammar is always the same).
 */
const UNUSABLE_PRESETS: Partial<Record<Activity, readonly FormsPreset[]>> = { forms: ['dictionary'], name: ['dictionary'] }
export const presetUsable = (activity: Activity, preset: FormsPreset) => !UNUSABLE_PRESETS[activity]?.includes(preset)
const usablePreset = (activity: Activity, preset: FormsPreset): FormsPreset => presetUsable(activity, preset) ? preset : 'common'

/** What an activity last used, kept while another activity is chosen. Answer by only for activities that have it. */
export interface PracticeChoices {
  readonly formsPreset: FormsPreset
  readonly challengeLevel?: ChallengeLevel
}

export interface LearnerSettings {
  readonly selectedChapters: readonly string[]
  readonly selectedWordTypes: readonly string[]
  readonly challengeLevel: ChallengeLevel
  readonly promptDirectionPreference: PromptDirectionPreference
  readonly appearancePreference: AppearancePreference
  readonly formsPreset: FormsPreset
  readonly hintPreference: HintPreference
  readonly palettePreference: PalettePreference
  readonly selectedTags: readonly string[]
  readonly customForms: CustomForms
  /** Chapters of the last review that was started, for "Last used". */
  readonly lastChapters: readonly string[]
  readonly activity: Activity
  /** Forms and Answer by of the activities not chosen now, so going back to one brings back what it last used. */
  readonly practiceByActivity: Partial<Record<Activity, PracticeChoices>>
  /** How many prompts a new review has, capped at the forms it can use; 0 for no limit. */
  readonly sessionLength: SessionLength
  /** The complete setups of the last reviews started from Study, latest first, for Start again. At most three. */
  readonly recentSetups: readonly RecentSetup[]
}

/** Everything Study chooses for a review, kept so it can be started again in one tap. */
export interface RecentSetup {
  readonly activity: Activity
  readonly selectedChapters: readonly string[]
  readonly selectedWordTypes: readonly string[]
  readonly selectedTags: readonly string[]
  readonly formsPreset: FormsPreset
  readonly customForms: CustomForms
  readonly challengeLevel: ChallengeLevel
  readonly promptDirectionPreference: PromptDirectionPreference
  readonly sessionLength: SessionLength
}

const MAX_RECENT_SETUPS = 3
const sorted = (values: readonly string[]) => [...values].sort()

/** The setup the Study choices describe, with lists in a fixed order so that equal setups compare equal. */
export function setupOf(settings: LearnerSettings): RecentSetup {
  const customForms = Object.fromEntries(CUSTOM_FORM_FEATURES.flatMap((feature) => settings.customForms[feature]?.length ? [[feature, sorted(settings.customForms[feature]!)]] : []))
  return {
    activity: settings.activity,
    selectedChapters: sorted(settings.selectedChapters),
    selectedWordTypes: sorted(settings.selectedWordTypes),
    selectedTags: sorted(settings.selectedTags),
    formsPreset: settings.formsPreset,
    customForms,
    challengeLevel: settings.challengeLevel,
    promptDirectionPreference: settings.promptDirectionPreference,
    sessionLength: settings.sessionLength,
  }
}

export const sameSetup = (a: RecentSetup, b: RecentSetup) => JSON.stringify(a) === JSON.stringify(b)

/** Puts the current setup first among the recent ones, once, keeping the last three. */
export function withRecentSetup(settings: LearnerSettings): LearnerSettings {
  const current = setupOf(settings)
  return { ...settings, recentSetups: [current, ...settings.recentSetups.filter((setup) => !sameSetup(setup, current))].slice(0, MAX_RECENT_SETUPS) }
}

/** The Study choices of a recent setup. The activity is chosen as on Study, so the one left keeps its own choices. */
export function applySetup(settings: LearnerSettings, setup: RecentSetup): LearnerSettings {
  const { activity, ...choices } = setup
  return { ...chooseActivity(settings, activity), ...choices }
}

export const defaultLearnerSettings: LearnerSettings = {
  selectedChapters: [],
  selectedWordTypes: [],
  challengeLevel: 'multiple-choice',
  promptDirectionPreference: 'random',
  appearancePreference: 'system',
  formsPreset: 'dictionary',
  hintPreference: 'always',
  palettePreference: 'blue',
  selectedTags: [],
  customForms: {},
  lastChapters: [],
  activity: 'recall',
  practiceByActivity: {},
  sessionLength: 20,
  recentSetups: [],
}

/** Fields added after settings were first stored; a stored record may lack them and gets their defaults. */
const LATER_SETTINGS = ['formsPreset', 'hintPreference', 'palettePreference', 'selectedTags', 'customForms', 'lastChapters', 'activity', 'practiceByActivity', 'sessionLength', 'recentSetups'] as const
type LaterSetting = (typeof LATER_SETTINGS)[number]

export type AttemptSource = 'normal-cycle' | 'reintroduced'
export type AttemptDirection = 'english-to-greek' | 'greek-to-english'

/** One first attempt at one displayed prompt, as review reports it. Progress adds it to the form's running totals. */
export interface AttemptRecord {
  /** Unique across sessions: `<sessionId>:<attempt number>`. */
  readonly attemptId: string
  readonly sessionId: string
  readonly entryId: string
  /** ISO-8601 UTC timestamp of the submission. */
  readonly recordedAt: string
  readonly correct: boolean
  readonly challengeLevel: ChallengeLevel
  readonly direction: AttemptDirection
  readonly source: AttemptSource
  /** Absent for recall, which is how every answer was recorded before activities existed. */
  readonly activity?: Activity
}

/**
 * Short keys for the totals of one activity, answer mode and direction, to keep stored progress small:
 * the mode (m = Choices, l = Typing, s = Exact typing) then the answer language (g = Greek, e = English).
 * Recall keys have no activity letter, as before activities existed, so stored progress never needs rewriting.
 * Other activities put their letter first (a = articles, f = forms, n = name, p = spelling, as s is Exact typing,
 * t = accent, for tonos, c = agreement, for concord), so Articles answered by tapping is `amg`.
 */
type LevelCode = 'm' | 'l' | 's'
type DirectionCode = 'g' | 'e'
export type TotalsKey = `${LevelCode}${DirectionCode}` | `${'a' | 'f' | 'n' | 'p' | 't' | 'c'}${LevelCode}${DirectionCode}`
const LEVEL_CODES: Record<ChallengeLevel, LevelCode> = { 'multiple-choice': 'm', 'loose-answer': 'l', 'strict-answer': 's' }
const DIRECTION_CODES: Record<AttemptDirection, DirectionCode> = { 'english-to-greek': 'g', 'greek-to-english': 'e' }
const ACTIVITY_CODES: Record<Activity, '' | 'a' | 'f' | 'n' | 'p' | 't' | 'c'> = { recall: '', articles: 'a', forms: 'f', name: 'n', spelling: 'p', accent: 't', agreement: 'c' }
export const totalsKey = (level: ChallengeLevel, direction: AttemptDirection, activity: Activity = 'recall'): TotalsKey =>
  `${ACTIVITY_CODES[activity]}${LEVEL_CODES[level]}${DIRECTION_CODES[direction]}` as TotalsKey
export const TOTALS_KEYS: readonly { readonly key: TotalsKey; readonly activity: Activity; readonly level: ChallengeLevel; readonly direction: AttemptDirection }[] =
  ACTIVITIES.flatMap((activity) => (['multiple-choice', 'loose-answer', 'strict-answer'] as const).flatMap((level) =>
    (['english-to-greek', 'greek-to-english'] as const).map((direction) => ({ key: totalsKey(level, direction, activity), activity, level, direction }))))

/** Running totals for one form. Size depends on how many forms were practised, never on how often. */
export interface FormProgress {
  /** [answered, correct] first attempts per activity, answer mode and direction; a missing key means none. */
  readonly counts: Readonly<Partial<Record<TotalsKey, readonly [answered: number, correct: number]>>>
  /** ISO-8601 UTC time of the latest answer, and whether it was correct (for later spaced repetition). */
  readonly lastSeen: string
  readonly lastCorrect: boolean
}

export interface ProgressTotals {
  /** Totals per form ID. */
  readonly forms: Readonly<Record<string, FormProgress>>
  /**
   * The attempt ID of the latest recorded answer. If the app stops after recording an answer but before saving
   * the review, the restored prompt is answered again with the same attempt ID, and this stops a second count.
   */
  readonly lastAttemptId?: string
}

export const emptyProgress: ProgressTotals = { forms: {} }

export interface SavedSessionSelection {
  readonly selectedChapters: readonly string[]
  readonly selectedWordTypes: readonly string[]
  readonly challengeLevel: ChallengeLevel
  readonly promptDirectionPreference: PromptDirectionPreference
  /** Absent in sessions saved before activities existed, which are recall. */
  readonly activity?: Activity
}

/** What the learner saw after an answer. It never holds typed text. */
export interface SavedFeedback {
  readonly correct: boolean
  /** The multiple-choice text that was selected, when the prompt was multiple choice. */
  readonly selected?: string
}

export interface SavedSession {
  readonly sessionId: string
  readonly selection: SavedSessionSelection
  /** Every entry that the saved queue can use, so a refreshed vocabulary can be checked. */
  readonly eligibleEntryIds: readonly string[]
  /** Deterministic marker for the eligible entries and selection used to create this snapshot. */
  readonly compatibilityFingerprint: string
  /**
   * The review engine's snapshot. This module keeps it opaque on purpose: the engine
   * validates it when it restores it. This keeps storage independent of the algorithm.
   */
  readonly queue: unknown
  /** Present only when the displayed prompt has been answered and awaits "Next". */
  readonly feedback?: SavedFeedback
  /** The prompts the review ends after. Absent for no limit, and in reviews saved before reviews had a length. */
  readonly limit?: number
  /** How the review has gone, for its end screen. Absent in reviews saved before reviews had results. */
  readonly results?: SessionResults
  /**
   * The entries prompts are drawn from, when that is only some of `eligibleEntryIds`: a review of the forms missed in
   * another review keeps that review's entries for wrong choices, hints and accepted answers. Absent means all of them.
   */
  readonly queueEntryIds?: readonly string[]
}

/** First answers right so far, and the entries answered wrong at least once, in the order they were first missed. */
export interface SessionResults {
  readonly correct: number
  readonly missed: readonly string[]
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
  return isSettings(settings) && writeRecord(LOCAL_STATE_KEYS.settings, SCHEMA_VERSIONS.settings, settings, storage)
}

export function loadSettings(storage = getBrowserStorage()): LearnerSettings {
  // Settings saved before a field existed are completed with its default.
  const value = readRecord(LOCAL_STATE_KEYS.settings, SCHEMA_VERSIONS.settings, isStoredSettings, storage)
  if (!value) return defaultLearnerSettings
  const settings = { ...defaultLearnerSettings, ...value }
  // Settings saved before presets could be turned off may pair Form building with Dictionary, which gives no prompts.
  return presetUsable(settings.activity, settings.formsPreset) ? settings : { ...settings, formsPreset: usablePreset(settings.activity, settings.formsPreset) }
}

/**
 * Chooses an activity. Each activity keeps its own Forms preset and, if it has one, Answer by: going back to Form
 * building brings back what it last used, and an activity chosen for the first time starts from the current ones.
 * A preset the new activity cannot use becomes Common.
 */
export function chooseActivity(settings: LearnerSettings, activity: Activity): LearnerSettings {
  if (activity === settings.activity) return settings
  const leaving: PracticeChoices = usesAnswerBy(settings.activity)
    ? { formsPreset: settings.formsPreset, challengeLevel: settings.challengeLevel }
    : { formsPreset: settings.formsPreset }
  const practiceByActivity = { ...settings.practiceByActivity, [settings.activity]: leaving }
  const saved = practiceByActivity[activity]
  return {
    ...settings,
    activity,
    formsPreset: usablePreset(activity, saved?.formsPreset ?? settings.formsPreset),
    challengeLevel: (usesAnswerBy(activity) && saved?.challengeLevel) || settings.challengeLevel,
    practiceByActivity,
  }
}

/**
 * The last progress read or written, per storage, with the exact text stored. Reading the same text again
 * returns it without parsing and checking every form, which keeps saving an answer quick when many forms
 * have been practised. Progress objects are never changed in place, so sharing one is safe.
 */
const progressCache = new WeakMap<StorageLike, { readonly serialized: string; readonly value: ProgressTotals }>()

export function saveProgress(progress: ProgressTotals, storage = getBrowserStorage()): boolean {
  // Only the outer shape is checked here: the app builds totals itself, and every read checks them in full.
  if (!storage || !isRecord(progress) || !isRecord(progress.forms)) return false
  try {
    const serialized = JSON.stringify({ version: SCHEMA_VERSIONS.progress, value: progress } satisfies VersionedRecord<ProgressTotals>)
    storage.setItem(LOCAL_STATE_KEYS.progress, serialized)
    progressCache.set(storage, { serialized, value: progress })
    return true
  } catch {
    return false
  }
}

/**
 * Reads the running totals. An answer log saved by an earlier version is converted to totals and saved
 * in the new form; if that save fails the log is left as it was, and is converted again next time.
 */
export function loadProgress(storage = getBrowserStorage()): ProgressTotals {
  if (!storage) return emptyProgress
  let serialized: string | null
  try {
    serialized = storage.getItem(LOCAL_STATE_KEYS.progress)
  } catch {
    return emptyProgress
  }
  if (!serialized) return emptyProgress
  const cached = progressCache.get(storage)
  if (cached?.serialized === serialized) return cached.value
  let stored: Partial<VersionedRecord<unknown>>
  try {
    stored = JSON.parse(serialized) as Partial<VersionedRecord<unknown>>
  } catch {
    return emptyProgress
  }
  if (!isRecord(stored)) return emptyProgress
  // Version 0 is read like the current version (see readRecord).
  if ((stored.version === SCHEMA_VERSIONS.progress || stored.version === 0) && isProgressTotals(stored.value)) {
    progressCache.set(storage, { serialized, value: stored.value })
    return stored.value
  }
  if (stored.version !== ANSWER_LOG_VERSION || !Array.isArray(stored.value)) return emptyProgress
  const converted = progressFromAttempts(uniqueByAttemptId(stored.value.filter(isAttemptRecord)))
  saveProgress(converted, storage)
  return converted
}

/** Adds one answer to a form's totals. Pure: the caller decides whether to save the result. */
export function addAttempt(progress: ProgressTotals, record: AttemptRecord): ProgressTotals {
  return { forms: { ...progress.forms, [record.entryId]: withAttempt(progress.forms[record.entryId], record) }, lastAttemptId: record.attemptId }
}

/** One form's totals with one more answer. */
function withAttempt(current: FormProgress | undefined, record: AttemptRecord): FormProgress {
  const key = totalsKey(record.challengeLevel, record.direction, record.activity)
  const [answered, correct] = current?.counts[key] ?? [0, 0]
  const later = !current || record.recordedAt >= current.lastSeen
  return {
    counts: { ...current?.counts, [key]: [answered + 1, correct + (record.correct ? 1 : 0)] },
    lastSeen: later ? record.recordedAt : current.lastSeen,
    lastCorrect: later ? record.correct : current.lastCorrect,
  }
}

/** Totals for a list of answers, oldest first. Used to convert the earlier answer log; linear in its length. */
export function progressFromAttempts(records: readonly AttemptRecord[]): ProgressTotals {
  const sorted = [...records].sort((first, second) => first.recordedAt.localeCompare(second.recordedAt))
  const forms: Record<string, FormProgress> = {}
  for (const record of sorted) forms[record.entryId] = withAttempt(forms[record.entryId], record)
  const last = sorted.at(-1)
  return last ? { forms, lastAttemptId: last.attemptId } : { forms }
}

/**
 * Adds one answer to the saved totals, unless it is the answer recorded last (see `lastAttemptId`).
 * This is the only write path that review uses, so a repeated submit can never count twice.
 * Returns `recorded`, `duplicate`, or `failed` when storage cannot be written.
 */
export function recordAttempt(record: AttemptRecord, storage = getBrowserStorage()): 'recorded' | 'duplicate' | 'failed' {
  if (!isAttemptRecord(record)) return 'failed'
  const existing = loadProgress(storage)
  if (existing.lastAttemptId === record.attemptId) return 'duplicate'
  return saveProgress(addAttempt(existing, record), storage) ? 'recorded' : 'failed'
}

/** Keeps only the forms that are in the current vocabulary dataset. */
export function reconcileProgress(progress: ProgressTotals, validEntryIds: ReadonlySet<string>): ProgressTotals {
  const forms = Object.fromEntries(Object.entries(progress.forms).filter(([entryId]) => validEntryIds.has(entryId)))
  return { ...progress, forms }
}

/** The number of first attempts recorded, over every form, mode and direction. */
export function answeredCount(progress: ProgressTotals, entryId?: string): number {
  const forms = entryId ? [progress.forms[entryId]].filter(Boolean) : Object.values(progress.forms)
  return forms.reduce((sum, form) => sum + Object.values(form.counts).reduce((n, pair) => n + (pair?.[0] ?? 0), 0), 0)
}

/** Removes performance history only; settings, snapshots, and vocabulary cache are untouched. */
export function resetProgress(storage = getBrowserStorage()): boolean {
  return removeRecord(LOCAL_STATE_KEYS.progress, storage)
}

export function saveSavedSession(session: SavedSession, storage = getBrowserStorage()): boolean {
  return isSavedSession(session) && writeRecord(LOCAL_STATE_KEYS.savedSession, SCHEMA_VERSIONS.savedSession, session, storage)
}

export function loadSavedSession(compatibility: SessionCompatibility = {}, storage = getBrowserStorage()): SavedSession | undefined {
  const session = readRecord(LOCAL_STATE_KEYS.savedSession, SCHEMA_VERSIONS.savedSession, isSavedSession, storage)
  if (!session || !isCompatibleSession(session, compatibility)) return undefined
  return session
}

/** Removes only the saved active session. Settings and progress are untouched. */
export function clearSavedSession(storage = getBrowserStorage()): boolean {
  return removeRecord(LOCAL_STATE_KEYS.savedSession, storage)
}

/** Produces a stable, non-cryptographic compatibility marker for local session restoration. */
export function sessionCompatibilityFingerprint(entryIds: readonly string[], selection: SavedSessionSelection): string {
  const canonical = JSON.stringify({
    entryIds: [...entryIds].sort(),
    selectedChapters: [...selection.selectedChapters].sort(),
    selectedWordTypes: [...selection.selectedWordTypes].sort(),
    challengeLevel: selection.challengeLevel,
    promptDirectionPreference: selection.promptDirectionPreference,
    // Left out for recall, so sessions saved before activities existed keep their fingerprint.
    ...(selection.activity && selection.activity !== 'recall' ? { activity: selection.activity } : {}),
  })
  let hash = 2166136261
  for (let index = 0; index < canonical.length; index += 1) {
    hash ^= canonical.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `v1-${(hash >>> 0).toString(16)}`
}

function writeRecord<T>(key: string, version: number, value: T, storage: StorageLike | undefined): boolean {
  if (!storage) return false
  try {
    storage.setItem(key, JSON.stringify({ version, value } satisfies VersionedRecord<T>))
    return true
  } catch {
    return false
  }
}

function removeRecord(key: string, storage: StorageLike | undefined): boolean {
  if (!storage) return false
  try {
    storage.removeItem(key)
    return true
  } catch {
    return false
  }
}

function readRecord<T>(key: string, version: number, validate: (value: unknown) => value is T, storage: StorageLike | undefined): T | undefined {
  if (!storage) return undefined
  try {
    const serialized = storage.getItem(key)
    if (!serialized) return undefined
    const record: unknown = JSON.parse(serialized)
    if (!record || typeof record !== 'object') return undefined
    const stored = record as Partial<VersionedRecord<unknown>>
    // Version 0 was never written by this app, but treating it as a validated payload
    // makes future migrations explicit and avoids accepting unknown schema versions.
    if (stored.version === 0) return validate(stored.value) ? stored.value : undefined
    return stored.version === version && validate(stored.value) ? stored.value : undefined
  } catch {
    return undefined
  }
}

function isSettings(value: unknown): value is LearnerSettings {
  return isStoredSettings(value) && LATER_SETTINGS.every((key) => value[key] !== undefined)
}

function isCustomForms(value: unknown): value is CustomForms {
  return isRecord(value) && Object.entries(value).every(([feature, values]) =>
    (CUSTOM_FORM_FEATURES as readonly string[]).includes(feature) && isStringArray(values)
      && values.every((v) => FEATURE_VALUES[feature as CustomFormFeature].includes(v)))
}

function isRecentSetup(value: unknown): value is RecentSetup {
  return isRecord(value)
    && isOneOf(value.activity, ACTIVITIES)
    && isStringArray(value.selectedChapters) && isStringArray(value.selectedWordTypes) && isStringArray(value.selectedTags)
    && isOneOf(value.formsPreset, ['dictionary', 'common', 'all', 'custom'])
    && isCustomForms(value.customForms)
    && isOneOf(value.challengeLevel, ['multiple-choice', 'loose-answer', 'strict-answer'])
    && isOneOf(value.promptDirectionPreference, ['english-to-greek', 'greek-to-english', 'random'])
    && (SESSION_LENGTHS as readonly unknown[]).includes(value.sessionLength)
}

function isPracticeByActivity(value: unknown): value is LearnerSettings['practiceByActivity'] {
  return isRecord(value) && Object.entries(value).every(([activity, choices]) => isOneOf(activity, ACTIVITIES)
    && isRecord(choices)
    && isOneOf(choices.formsPreset, ['dictionary', 'common', 'all', 'custom'])
    && (choices.challengeLevel === undefined || isOneOf(choices.challengeLevel, ['multiple-choice', 'loose-answer', 'strict-answer'])))
}

/** A stored settings record, which may predate the fields in LATER_SETTINGS. */
function isStoredSettings(value: unknown): value is Omit<LearnerSettings, LaterSetting> & Partial<LearnerSettings> {
  if (!isRecord(value)) return false
  return (value.formsPreset === undefined || isOneOf(value.formsPreset, ['dictionary', 'common', 'all', 'custom']))
    && (value.hintPreference === undefined || isOneOf(value.hintPreference, ['always', 'tap']))
    && (value.palettePreference === undefined || isOneOf(value.palettePreference, ['blue', 'sand']))
    && (value.selectedTags === undefined || isStringArray(value.selectedTags))
    && (value.customForms === undefined || isCustomForms(value.customForms))
    && (value.lastChapters === undefined || isStringArray(value.lastChapters))
    && (value.activity === undefined || isOneOf(value.activity, ACTIVITIES))
    && (value.practiceByActivity === undefined || isPracticeByActivity(value.practiceByActivity))
    && (value.sessionLength === undefined || (SESSION_LENGTHS as readonly unknown[]).includes(value.sessionLength))
    && (value.recentSetups === undefined || (Array.isArray(value.recentSetups) && value.recentSetups.length <= MAX_RECENT_SETUPS && value.recentSetups.every(isRecentSetup)))
    && isStringArray(value.selectedChapters)
    && isStringArray(value.selectedWordTypes)
    && isOneOf(value.challengeLevel, ['multiple-choice', 'loose-answer', 'strict-answer'])
    && isOneOf(value.promptDirectionPreference, ['english-to-greek', 'greek-to-english', 'random'])
    && isOneOf(value.appearancePreference, ['system', 'light', 'dark'])
}

function isAttemptRecord(value: unknown): value is AttemptRecord {
  return isRecord(value)
    && isNonEmptyString(value.attemptId)
    && isNonEmptyString(value.sessionId)
    && isNonEmptyString(value.entryId)
    && value.attemptId.startsWith(`${value.sessionId}:`)
    && isUtcTimestamp(value.recordedAt)
    && typeof value.correct === 'boolean'
    && isOneOf(value.challengeLevel, ['multiple-choice', 'loose-answer', 'strict-answer'])
    && isOneOf(value.direction, ['english-to-greek', 'greek-to-english'])
    && isOneOf(value.source, ['normal-cycle', 'reintroduced'])
    && (value.activity === undefined || isOneOf(value.activity, ACTIVITIES))
}

function isProgressTotals(value: unknown): value is ProgressTotals {
  if (!isRecord(value) || !isRecord(value.forms)) return false
  if (value.lastAttemptId !== undefined && !isNonEmptyString(value.lastAttemptId)) return false
  const keys = new Set<string>(TOTALS_KEYS.map(({ key }) => key))
  return Object.values(value.forms).every((form) => isRecord(form)
    && isRecord(form.counts)
    && Object.entries(form.counts).every(([key, pair]) => keys.has(key) && Array.isArray(pair) && pair.length === 2
      && Number.isSafeInteger(pair[0]) && Number.isSafeInteger(pair[1]) && pair[1] >= 0 && pair[1] <= pair[0])
    && isUtcTimestamp(form.lastSeen)
    && typeof form.lastCorrect === 'boolean')
}

function uniqueByAttemptId(records: readonly AttemptRecord[]): readonly AttemptRecord[] {
  const seen = new Set<string>()
  return records.filter((record) => !seen.has(record.attemptId) && Boolean(seen.add(record.attemptId)))
}

function isSavedSession(value: unknown): value is SavedSession {
  if (!isRecord(value) || !isNonEmptyString(value.sessionId) || !isSessionSelection(value.selection) || !isStringArray(value.eligibleEntryIds) || typeof value.compatibilityFingerprint !== 'string') return false
  if (value.queue === undefined || value.queue === null) return false
  if (new Set(value.eligibleEntryIds).size !== value.eligibleEntryIds.length) return false
  if (value.feedback !== undefined && !isSavedFeedback(value.feedback)) return false
  if (value.limit !== undefined && !(Number.isSafeInteger(value.limit) && (value.limit as number) > 0)) return false
  const ids = new Set(value.eligibleEntryIds)
  const within = (list: readonly string[]) => new Set(list).size === list.length && list.every((id) => ids.has(id))
  if (value.results !== undefined && !(isRecord(value.results) && Number.isSafeInteger(value.results.correct) && (value.results.correct as number) >= 0
    && isStringArray(value.results.missed) && within(value.results.missed))) return false
  if (value.queueEntryIds !== undefined && !(isStringArray(value.queueEntryIds) && value.queueEntryIds.length > 0 && within(value.queueEntryIds))) return false
  return value.compatibilityFingerprint === sessionCompatibilityFingerprint(value.eligibleEntryIds, value.selection)
}

function isSavedFeedback(value: unknown): value is SavedFeedback {
  return isRecord(value) && typeof value.correct === 'boolean' && (value.selected === undefined || typeof value.selected === 'string')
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
    && (value.activity === undefined || isOneOf(value.activity, ACTIVITIES))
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

function isUtcTimestamp(value: unknown): value is string {
  return typeof value === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/i.test(value)
    && !Number.isNaN(Date.parse(value))
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value)
}
