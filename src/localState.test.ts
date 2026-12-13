import { describe, expect, test } from 'vitest'
import {
  LOCAL_STATE_KEYS,
  defaultLearnerSettings,
  appendAttemptRecord,
  clearSavedSession,
  loadProgress,
  loadSavedSession,
  loadSettings,
  reconcileProgress,
  resetProgress,
  saveProgress,
  saveSavedSession,
  saveSettings,
  sessionCompatibilityFingerprint,
  type LearnerSettings,
  type AttemptRecord,
  type ProgressRecords,
  type SavedSession,
  type SavedSessionSelection,
  type StorageLike,
} from './localState'

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const settings: LearnerSettings = {
  ...defaultLearnerSettings,
  selectedChapters: ['1 - Welcome'], selectedWordTypes: ['noun'], challengeLevel: 'strict-answer', promptDirectionPreference: 'greek-to-english', appearancePreference: 'dark', formsPreset: 'common', hintPreference: 'tap',
}
const selection: SavedSessionSelection = { ...settings }
const attempt = (n: number, entryId = 'v1:one', correct = true): AttemptRecord => ({
  attemptId: `s1:${n}`, sessionId: 's1', entryId, recordedAt: '2026-01-01T00:00:00.000Z', correct,
  challengeLevel: 'strict-answer', direction: 'greek-to-english', source: 'normal-cycle',
})
const progress: ProgressRecords = [attempt(1), attempt(2, 'v1:two', false)]
const session = (): SavedSession => ({
  sessionId: 's1', eligibleEntryIds: ['v1:one', 'v1:two'], selection, queue: { any: 'engine data' },
  compatibilityFingerprint: sessionCompatibilityFingerprint(['v1:one', 'v1:two'], selection),
})

describe('local learner state', () => {
  test('provides sensible first-launch defaults', () => {
    const storage = new MemoryStorage()
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    expect(loadProgress(storage)).toEqual([])
    expect(loadSavedSession({}, storage)).toBeUndefined()
  })

  test('round-trips settings, progress, and a compatible saved session', () => {
    const storage = new MemoryStorage()
    expect(saveSettings(settings, storage)).toBe(true)
    expect(saveProgress(progress, storage)).toBe(true)
    expect(saveSavedSession(session(), storage)).toBe(true)
    expect(loadSettings(storage)).toEqual(settings)
    expect(loadProgress(storage)).toEqual(progress)
    expect(loadSavedSession({ validEntryIds: new Set(['v1:one', 'v1:two']), selection }, storage)).toEqual(session())
  })

  test('migrates a validated v0 record but safely ignores unknown versions', () => {
    const storage = new MemoryStorage()
    storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 0, value: settings }))
    expect(loadSettings(storage)).toEqual(settings)
    storage.setItem(LOCAL_STATE_KEYS.progress, JSON.stringify({ version: 99, value: progress }))
    expect(loadProgress(storage)).toEqual([])
    // Version 1 was the earlier per-entry totals format. It is ignored, not misread.
    storage.setItem(LOCAL_STATE_KEYS.progress, JSON.stringify({ version: 1, value: { 'v1:one': { entryId: 'v1:one', attempts: 1, correctFirstAttempts: 1, incorrectFirstAttempts: 0 } } }))
    expect(loadProgress(storage)).toEqual([])
    storage.setItem(LOCAL_STATE_KEYS.savedSession, JSON.stringify({ version: 1, value: session() }))
    expect(loadSavedSession({}, storage)).toBeUndefined()
  })

  test('contains corrupt or invalid portions without losing valid portions', () => {
    const storage = new MemoryStorage()
    saveSettings(settings, storage)
    saveProgress(progress, storage)
    saveSavedSession(session(), storage)
    storage.setItem(LOCAL_STATE_KEYS.settings, '{bad json')
    storage.setItem(LOCAL_STATE_KEYS.progress, '{bad json')
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    expect(loadProgress(storage)).toEqual([])
    expect(loadSavedSession({}, storage)).toEqual(session())
  })

  test('completes settings saved before the palette, tags, custom forms and last chapters existed', () => {
    const storage = new MemoryStorage()
    const older: Partial<LearnerSettings> = { ...settings }
    for (const key of ['palettePreference', 'selectedTags', 'customForms', 'lastChapters'] as const) delete older[key]
    storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: older }))
    expect(loadSettings(storage)).toEqual({ ...older, palettePreference: 'blue', selectedTags: [], customForms: {}, lastChapters: [] })
    const custom = { ...settings, palettePreference: 'sand' as const, formsPreset: 'custom' as const, customForms: { case: ['gen'], tense: ['past', 'future'] } }
    saveSettings(custom, storage)
    expect(loadSettings(storage)).toEqual(custom)
  })

  test('rejects custom forms with an unknown group or value', () => {
    const storage = new MemoryStorage()
    for (const customForms of [{ mood: ['ind'] }, { case: ['dative'] }, { case: 'gen' }]) {
      storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...settings, customForms } }))
      expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    }
  })

  test('rejects invalid settings enums and progress counter invariants', () => {
    const storage = new MemoryStorage()
    storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...settings, appearancePreference: 'neon' } }))
    storage.setItem(LOCAL_STATE_KEYS.progress, JSON.stringify({ version: 2, value: [{ ...attempt(1), challengeLevel: 'impossible' }, attempt(2), attempt(2), { ...attempt(3), recordedAt: 'yesterday' }, { ...attempt(4), attemptId: 'other:4' }] }))
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    // Invalid and duplicate records are dropped one by one. The valid record is kept.
    expect(loadProgress(storage)).toEqual([attempt(2)])
  })

  test('clears only incompatible saved sessions', () => {
    const storage = new MemoryStorage()
    saveSettings(settings, storage); saveProgress(progress, storage); saveSavedSession(session(), storage)
    expect(loadSavedSession({ validEntryIds: new Set(['v1:one']) }, storage)).toBeUndefined()
    expect(loadSettings(storage)).toEqual(settings)
    expect(loadProgress(storage)).toEqual(progress)
  })

  test('rejects a session whose fingerprint no longer matches its contents', () => {
    const storage = new MemoryStorage()
    storage.setItem(LOCAL_STATE_KEYS.savedSession, JSON.stringify({ version: 1, value: { ...session(), compatibilityFingerprint: 'v1-tampered' } }))
    expect(loadSavedSession({}, storage)).toBeUndefined()
  })

  test('reset removes progress only and leaves session, settings, and vocabulary cache intact', () => {
    const storage = new MemoryStorage()
    saveSettings(settings, storage); saveProgress(progress, storage); saveSavedSession(session(), storage)
    storage.setItem('greek-learning-app.vocabulary-cache.v1', 'cached vocabulary')
    expect(resetProgress(storage)).toBe(true)
    expect(loadProgress(storage)).toEqual([])
    expect(loadSettings(storage)).toEqual(settings)
    expect(loadSavedSession({}, storage)).toEqual(session())
    expect(storage.getItem('greek-learning-app.vocabulary-cache.v1')).toBe('cached vocabulary')
  })

  test('preserves retained IDs across refreshes and safely omits removed IDs during reconciliation', () => {
    const retained = reconcileProgress([...progress, attempt(3, 'removed')], new Set(['v1:one', 'v1:two', 'v1:new']))
    expect(retained).toEqual(progress)
    expect(reconcileProgress(progress, new Set(['v1:one']))).toEqual([attempt(1)])
  })

  test('returns safe results if storage is unavailable or I/O fails', () => {
    const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }
    // In a non-browser runtime the module's browser-storage lookup returns undefined;
    // an I/O failure follows the same safe-default/failure-result contract.
    expect(loadSettings(broken)).toEqual(defaultLearnerSettings)
    expect(loadProgress(broken)).toEqual([])
    expect(saveSettings(settings, broken)).toBe(false)
    expect(saveProgress(progress, broken)).toBe(false)
    expect(appendAttemptRecord(attempt(1), broken)).toBe('failed')
    expect(clearSavedSession(broken)).toBe(false)
    expect(resetProgress(broken)).toBe(false)
  })

  test('appends each attempt ID once and keeps earlier records', () => {
    const storage = new MemoryStorage()
    expect(appendAttemptRecord(attempt(1), storage)).toBe('recorded')
    expect(appendAttemptRecord(attempt(1, 'v1:one', false), storage)).toBe('duplicate')
    expect(appendAttemptRecord(attempt(2), storage)).toBe('recorded')
    expect(loadProgress(storage)).toEqual([attempt(1), attempt(2)])
    expect(appendAttemptRecord({ ...attempt(3), attemptId: 'wrong-prefix:3' }, storage)).toBe('failed')
  })

  test('clears only the saved session', () => {
    const storage = new MemoryStorage()
    saveSettings(settings, storage); saveProgress(progress, storage); saveSavedSession(session(), storage)
    expect(clearSavedSession(storage)).toBe(true)
    expect(loadSavedSession({}, storage)).toBeUndefined()
    expect(loadSettings(storage)).toEqual(settings)
    expect(loadProgress(storage)).toEqual(progress)
  })

  test('rejects saved sessions that have no queue or a bad feedback value', () => {
    const storage = new MemoryStorage()
    for (const bad of [{ ...session(), queue: null }, { ...session(), feedback: { correct: 'yes' } }, { ...session(), sessionId: '' }, { ...session(), eligibleEntryIds: ['v1:one', 'v1:one'] }]) {
      storage.setItem(LOCAL_STATE_KEYS.savedSession, JSON.stringify({ version: 2, value: bad }))
      expect(loadSavedSession({}, storage)).toBeUndefined()
    }
    expect(saveSavedSession({ ...session(), feedback: { correct: true, selected: 'x' } }, storage)).toBe(true)
  })
})
