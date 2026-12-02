import { describe, expect, test } from 'vitest'
import {
  LOCAL_STATE_KEYS,
  defaultLearnerSettings,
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
  type ProgressByEntryId,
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
  selectedChapters: ['1 - Welcome'], selectedWordTypes: ['noun'], challengeLevel: 'strict-answer', promptDirectionPreference: 'greek-to-english', appearancePreference: 'dark',
}
const selection: SavedSessionSelection = { ...settings }
const progress: ProgressByEntryId = {
  'v1:one': { entryId: 'v1:one', attempts: 3, correctFirstAttempts: 2, incorrectFirstAttempts: 1, lastReviewed: { reviewedAt: '2026-01-01T00:00:00.000Z' } },
}
const session = (): SavedSession => ({
  eligibleEntryIds: ['v1:one', 'v1:two'], queueOrder: ['v1:two', 'v1:one'], currentPosition: 1, selection,
  compatibilityFingerprint: sessionCompatibilityFingerprint(['v1:one', 'v1:two'], selection),
})

describe('local learner state', () => {
  test('provides sensible first-launch defaults', () => {
    const storage = new MemoryStorage()
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    expect(loadProgress(storage)).toEqual({})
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
    expect(loadProgress(storage)).toEqual({})
  })

  test('contains corrupt or invalid portions without losing valid portions', () => {
    const storage = new MemoryStorage()
    saveSettings(settings, storage)
    saveProgress(progress, storage)
    saveSavedSession(session(), storage)
    storage.setItem(LOCAL_STATE_KEYS.settings, '{bad json')
    storage.setItem(LOCAL_STATE_KEYS.progress, JSON.stringify({ version: 1, value: { 'v1:one': { ...progress['v1:one'], attempts: 3.5 } } }))
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    expect(loadProgress(storage)).toEqual({})
    expect(loadSavedSession({}, storage)).toEqual(session())
  })

  test('rejects invalid settings enums and progress counter invariants', () => {
    const storage = new MemoryStorage()
    storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...settings, appearancePreference: 'neon' } }))
    storage.setItem(LOCAL_STATE_KEYS.progress, JSON.stringify({ version: 1, value: { 'v1:one': { ...progress['v1:one'], attempts: 4 } } }))
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    expect(loadProgress(storage)).toEqual({})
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
    expect(loadProgress(storage)).toEqual({})
    expect(loadSettings(storage)).toEqual(settings)
    expect(loadSavedSession({}, storage)).toEqual(session())
    expect(storage.getItem('greek-learning-app.vocabulary-cache.v1')).toBe('cached vocabulary')
  })

  test('preserves retained IDs across refreshes and safely omits removed IDs during reconciliation', () => {
    const retained = reconcileProgress({ ...progress, removed: { entryId: 'removed', attempts: 1, correctFirstAttempts: 1, incorrectFirstAttempts: 0 } }, new Set(['v1:one', 'v1:new']))
    expect(retained).toEqual(progress)
  })

  test('returns safe results if storage is unavailable or I/O fails', () => {
    const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }
    // In a non-browser runtime the module's browser-storage lookup returns undefined;
    // an I/O failure follows the same safe-default/failure-result contract.
    expect(loadSettings(broken)).toEqual(defaultLearnerSettings)
    expect(loadProgress(broken)).toEqual({})
    expect(saveSettings(settings, broken)).toBe(false)
    expect(saveProgress(progress, broken)).toBe(false)
    expect(resetProgress(broken)).toBe(false)
  })
})
