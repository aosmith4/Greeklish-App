import { describe, expect, test } from 'vitest'
import {
  LOCAL_STATE_KEYS,
  defaultLearnerSettings,
  applySetup,
  chooseActivity,
  setupOf,
  withRecentSetup,
  addAttempt,
  answeredCount,
  emptyProgress,
  progressFromAttempts,
  recordAttempt,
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
  totalsKey,
  type LearnerSettings,
  type AttemptRecord,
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
const progress = progressFromAttempts([attempt(1), attempt(2, 'v1:two', false)])
const session = (): SavedSession => ({
  sessionId: 's1', eligibleEntryIds: ['v1:one', 'v1:two'], selection, queue: { any: 'engine data' },
  compatibilityFingerprint: sessionCompatibilityFingerprint(['v1:one', 'v1:two'], selection),
})

describe('local learner state', () => {
  test('provides sensible first-launch defaults', () => {
    const storage = new MemoryStorage()
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    expect(loadProgress(storage)).toEqual(emptyProgress)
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
    expect(loadProgress(storage)).toEqual(emptyProgress)
    // Version 1 was the earlier per-entry totals format. It is ignored, not misread.
    storage.setItem(LOCAL_STATE_KEYS.progress, JSON.stringify({ version: 1, value: { 'v1:one': { entryId: 'v1:one', attempts: 1, correctFirstAttempts: 1, incorrectFirstAttempts: 0 } } }))
    expect(loadProgress(storage)).toEqual(emptyProgress)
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
    expect(loadProgress(storage)).toEqual(emptyProgress)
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
    // When an old answer log is converted, invalid and duplicate records are dropped one by one. The valid record is kept.
    expect(loadProgress(storage)).toEqual(progressFromAttempts([attempt(2)]))
    // Totals where more answers are correct than answered, or with an unknown mode, are not read.
    for (const counts of [{ se: [1, 2] }, { xe: [1, 1] }, { se: [1.5, 1] }]) {
      storage.setItem(LOCAL_STATE_KEYS.progress, JSON.stringify({ version: 3, value: { forms: { 'v1:one': { counts, lastSeen: '2026-01-01T00:00:00.000Z', lastCorrect: true } } } }))
      expect(loadProgress(storage)).toEqual(emptyProgress)
    }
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
    expect(loadProgress(storage)).toEqual(emptyProgress)
    expect(loadSettings(storage)).toEqual(settings)
    expect(loadSavedSession({}, storage)).toEqual(session())
    expect(storage.getItem('greek-learning-app.vocabulary-cache.v1')).toBe('cached vocabulary')
  })

  test('preserves retained IDs across refreshes and safely omits removed IDs during reconciliation', () => {
    const retained = reconcileProgress(progressFromAttempts([attempt(1), attempt(2, 'v1:two', false), attempt(3, 'removed')]), new Set(['v1:one', 'v1:two', 'v1:new']))
    expect(retained.forms).toEqual(progress.forms)
    expect(reconcileProgress(progress, new Set(['v1:one'])).forms).toEqual(progressFromAttempts([attempt(1)]).forms)
  })

  test('returns safe results if storage is unavailable or I/O fails', () => {
    const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }
    // In a non-browser runtime the module's browser-storage lookup returns undefined;
    // an I/O failure follows the same safe-default/failure-result contract.
    expect(loadSettings(broken)).toEqual(defaultLearnerSettings)
    expect(loadProgress(broken)).toEqual(emptyProgress)
    expect(saveSettings(settings, broken)).toBe(false)
    expect(saveProgress(progress, broken)).toBe(false)
    expect(recordAttempt(attempt(1), broken)).toBe('failed')
    expect(clearSavedSession(broken)).toBe(false)
    expect(resetProgress(broken)).toBe(false)
  })

  test('counts the latest attempt ID once and adds each answer to the totals', () => {
    const storage = new MemoryStorage()
    expect(recordAttempt(attempt(1), storage)).toBe('recorded')
    expect(recordAttempt(attempt(1, 'v1:one', false), storage)).toBe('duplicate')
    expect(recordAttempt(attempt(2), storage)).toBe('recorded')
    expect(loadProgress(storage)).toEqual(progressFromAttempts([attempt(1), attempt(2)]))
    expect(answeredCount(loadProgress(storage))).toBe(2)
    expect(recordAttempt({ ...attempt(3), attemptId: 'wrong-prefix:3' }, storage)).toBe('failed')
  })

  test('keeps totals per answer mode and direction, and the latest answer', () => {
    let totals = addAttempt(emptyProgress, attempt(1))
    totals = addAttempt(totals, { ...attempt(2, 'v1:one', false), challengeLevel: 'multiple-choice', direction: 'english-to-greek', recordedAt: '2026-01-02T00:00:00.000Z' })
    totals = addAttempt(totals, { ...attempt(3), recordedAt: '2026-01-03T00:00:00.000Z' })
    expect(totals).toEqual({
      forms: { 'v1:one': { counts: { se: [2, 2], mg: [1, 0] }, lastSeen: '2026-01-03T00:00:00.000Z', lastCorrect: true } },
      lastAttemptId: 's1:3',
    })
  })

  test('converts an answer log saved by an earlier version once, and keeps it if the new totals cannot be saved', () => {
    const log = [attempt(1), attempt(2, 'v1:two', false)]
    const storage = new MemoryStorage()
    storage.setItem(LOCAL_STATE_KEYS.progress, JSON.stringify({ version: 2, value: log }))
    expect(loadProgress(storage)).toEqual(progress)
    expect(JSON.parse(storage.getItem(LOCAL_STATE_KEYS.progress)!)).toEqual({ version: 3, value: progress })

    const full = new MemoryStorage()
    const stored = JSON.stringify({ version: 2, value: log })
    full.setItem(LOCAL_STATE_KEYS.progress, stored)
    full.setItem = () => { throw new Error('quota') }
    expect(loadProgress(full)).toEqual(progress)
    expect(full.getItem(LOCAL_STATE_KEYS.progress)).toBe(stored)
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

  describe('choosing an activity', () => {
    test('each activity keeps its own Forms and Answer by; a new one starts from the current ones', () => {
      const meaning: LearnerSettings = { ...defaultLearnerSettings, formsPreset: 'dictionary', challengeLevel: 'loose-answer' }
      // Form building cannot use Dictionary, so it starts on Common; it takes Typing over from Meaning.
      const forms = chooseActivity(meaning, 'forms')
      expect(forms).toMatchObject({ activity: 'forms', formsPreset: 'common', challengeLevel: 'loose-answer' })
      expect(forms.practiceByActivity).toEqual({ recall: { formsPreset: 'dictionary', challengeLevel: 'loose-answer' } })

      // Accent is answered by tapping: it keeps a Forms preset but never takes or changes Answer by.
      const accent = chooseActivity({ ...forms, formsPreset: 'all', challengeLevel: 'strict-answer' }, 'accent')
      expect(accent).toMatchObject({ activity: 'accent', formsPreset: 'all', challengeLevel: 'strict-answer' })
      const backToMeaning = chooseActivity({ ...accent, formsPreset: 'custom' }, 'recall')
      expect(backToMeaning).toMatchObject({ activity: 'recall', formsPreset: 'dictionary', challengeLevel: 'loose-answer' })
      expect(backToMeaning.practiceByActivity.accent).toEqual({ formsPreset: 'custom' })

      // Going back to Form building brings back what it last used.
      expect(chooseActivity(backToMeaning, 'forms')).toMatchObject({ formsPreset: 'all', challengeLevel: 'strict-answer' })
      expect(chooseActivity(backToMeaning, 'recall')).toBe(backToMeaning)
    })

    test('keeps the choices of other activities across a reload, and repairs a preset an activity cannot use', () => {
      const storage = new MemoryStorage()
      const chosen = chooseActivity({ ...defaultLearnerSettings, challengeLevel: 'strict-answer' }, 'name')
      expect(saveSettings(chosen, storage)).toBe(true)
      expect(loadSettings(storage)).toEqual(chosen)

      // Saved before Dictionary could be turned off: Form building with Dictionary gives no prompts, so it reads as Common.
      storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...defaultLearnerSettings, activity: 'forms', formsPreset: 'dictionary' } }))
      expect(loadSettings(storage)).toMatchObject({ activity: 'forms', formsPreset: 'common' })
      // Saved before activities kept their own choices.
      const older: Record<string, unknown> = { ...defaultLearnerSettings }
      delete older.practiceByActivity
      storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: older }))
      expect(loadSettings(storage).practiceByActivity).toEqual({})
      // An unknown activity or preset makes the record invalid, like any other bad setting.
      storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...defaultLearnerSettings, practiceByActivity: { recall: { formsPreset: 'some' } } } }))
      expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    })
  })

  test('the session length is kept, defaults to 20, and must be one the Study screen offers', () => {
    const storage = new MemoryStorage()
    expect(defaultLearnerSettings.sessionLength).toBe(20)
    expect(saveSettings({ ...defaultLearnerSettings, sessionLength: 0 }, storage)).toBe(true)
    expect(loadSettings(storage).sessionLength).toBe(0)
    storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...defaultLearnerSettings, sessionLength: 15 } }))
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
  })

  describe('recent setups for Start again', () => {
    const base: LearnerSettings = { ...defaultLearnerSettings, selectedChapters: ['2', '1'] }
    test('a started setup goes first, once whatever the order of its lists, and only the last three are kept', () => {
      const first = withRecentSetup(base)
      expect(first.recentSetups).toEqual([setupOf(base)])
      expect(first.recentSetups[0].selectedChapters).toEqual(['1', '2'])
      // The same chapters chosen in another order are the same setup.
      expect(withRecentSetup({ ...first, selectedChapters: ['1', '2'] }).recentSetups).toHaveLength(1)
      let settings = first
      for (const chapter of ['3', '4', '5']) settings = withRecentSetup({ ...settings, selectedChapters: [chapter] })
      expect(settings.recentSetups.map(setup => setup.selectedChapters)).toEqual([['5'], ['4'], ['3']])
    })

    test('applying a setup brings back every Study choice, and the activity left keeps its own', () => {
      const accent = withRecentSetup({ ...defaultLearnerSettings, activity: 'accent', formsPreset: 'all', selectedChapters: ['3'], sessionLength: 10 })
      const meaning = chooseActivity({ ...accent, challengeLevel: 'loose-answer' }, 'recall')
      const applied = applySetup({ ...meaning, selectedChapters: ['1'] }, accent.recentSetups[0])
      expect(setupOf(applied)).toEqual(accent.recentSetups[0])
      expect(applied.practiceByActivity.recall).toEqual({ formsPreset: 'all', challengeLevel: 'loose-answer' })
    })

    test('stored setups must be valid, and at most three', () => {
      const storage = new MemoryStorage()
      const setup = setupOf(defaultLearnerSettings)
      expect(saveSettings({ ...defaultLearnerSettings, recentSetups: [setup] }, storage)).toBe(true)
      expect(loadSettings(storage).recentSetups).toEqual([setup])
      for (const recentSetups of [[setup, setup, setup, setup], [{ ...setup, activity: 'cloze' }], [{ ...setup, sessionLength: 15 }]]) {
        storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...defaultLearnerSettings, recentSetups } }))
        expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
      }
    })
  })

  describe('activities', () => {
    test('settings saved before activities existed load as Meaning (recall), and Articles is kept', () => {
      const storage = new MemoryStorage()
      const older: Record<string, unknown> = { ...settings }
      delete older.activity
      storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: older }))
      expect(loadSettings(storage).activity).toBe('recall')
      expect(saveSettings({ ...settings, activity: 'articles' }, storage)).toBe(true)
      expect(loadSettings(storage).activity).toBe('articles')
      storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...settings, activity: 'cloze' } }))
      expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    })

    test('recall keeps its two-letter keys; Articles has its own', () => {
      expect(totalsKey('loose-answer', 'english-to-greek')).toBe('lg')
      expect(totalsKey('loose-answer', 'english-to-greek', 'recall')).toBe('lg')
      expect(totalsKey('multiple-choice', 'english-to-greek', 'articles')).toBe('amg')
      expect(totalsKey('strict-answer', 'english-to-greek', 'forms')).toBe('fsg')
      const storage = new MemoryStorage()
      expect(recordAttempt({ ...attempt(1), challengeLevel: 'multiple-choice', direction: 'english-to-greek', activity: 'articles' }, storage)).toBe('recorded')
      expect(recordAttempt({ ...attempt(2), challengeLevel: 'multiple-choice', direction: 'english-to-greek' }, storage)).toBe('recorded')
      expect(loadProgress(storage).forms['v1:one'].counts).toEqual({ amg: [1, 1], mg: [1, 1] })
      expect(answeredCount(loadProgress(storage))).toBe(2)
    })

    test('a session saved before activities existed keeps its fingerprint, so it still resumes', () => {
      const older: SavedSessionSelection = { selectedChapters: selection.selectedChapters, selectedWordTypes: selection.selectedWordTypes, challengeLevel: selection.challengeLevel, promptDirectionPreference: selection.promptDirectionPreference }
      expect(sessionCompatibilityFingerprint(['a'], { ...older, activity: 'recall' })).toBe(sessionCompatibilityFingerprint(['a'], older))
      expect(sessionCompatibilityFingerprint(['a'], { ...older, activity: 'articles' })).not.toBe(sessionCompatibilityFingerprint(['a'], older))
      const storage = new MemoryStorage()
      const articles = { ...selection, activity: 'articles' as const }
      expect(saveSavedSession({ ...session(), selection: articles, compatibilityFingerprint: sessionCompatibilityFingerprint(['v1:one', 'v1:two'], articles) }, storage)).toBe(true)
      expect(loadSavedSession({}, storage)?.selection.activity).toBe('articles')
    })
  })
})
