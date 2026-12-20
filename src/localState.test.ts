import { describe, expect, test } from 'vitest'
import {
  LEGACY_KEYS,
  LOCAL_STATE_KEYS,
  defaultLearnerSettings,
  applySetup,
  chooseActivity,
  setupOf,
  withRecentSetup,
  addAttempt,
  answeredCount,
  emptyProgress,
  isFormProgress,
  isSavedSession,
  isUsableSession,
  loadSettings,
  reconcileProgress,
  removeLegacyRecords,
  saveSettings,
  sessionCompatibilityFingerprint,
  totalsKey,
  type LearnerSettings,
  type AttemptRecord,
  type SavedSession,
  type SavedSessionSelection,
  type StorageLike,
} from './localState'
import { localDay } from './schedule'
import { progressFrom } from './test/progress'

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
const progress = progressFrom([attempt(1), attempt(2, 'v1:two', false)])
const session = (): SavedSession => ({
  sessionId: 's1', eligibleEntryIds: ['v1:one', 'v1:two'], selection, queue: { any: 'engine data' },
  compatibilityFingerprint: sessionCompatibilityFingerprint(['v1:one', 'v1:two'], selection),
})
const day = (iso: string) => localDay(new Date(iso))

describe('local learner state', () => {
  test('provides sensible first-launch defaults', () => {
    expect(loadSettings(new MemoryStorage())).toEqual(defaultLearnerSettings)
    expect(answeredCount(emptyProgress)).toBe(0)
  })

  test('round-trips settings and migrates a validated v0 record, but ignores unknown versions', () => {
    const storage = new MemoryStorage()
    expect(saveSettings(settings, storage)).toBe(true)
    expect(loadSettings(storage)).toEqual(settings)
    storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 0, value: settings }))
    expect(loadSettings(storage)).toEqual(settings)
    storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 99, value: settings }))
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
    storage.setItem(LOCAL_STATE_KEYS.settings, '{bad json')
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
  })

  test('settings are the only record kept in localStorage', () => {
    expect(Object.values(LOCAL_STATE_KEYS)).toEqual(['greek-learning-app.local-state.settings.v1'])
  })

  test('the fresh start removes the old progress, review and vocabulary records and keeps settings', () => {
    const storage = new MemoryStorage()
    saveSettings(settings, storage)
    for (const key of LEGACY_KEYS) storage.setItem(key, 'old')
    storage.setItem('another-site-key', 'kept')
    removeLegacyRecords(storage)
    expect([...storage.values.keys()].sort()).toEqual(['another-site-key', LOCAL_STATE_KEYS.settings])
    expect(loadSettings(storage)).toEqual(settings)
    // A storage that throws is left as it is.
    const broken: StorageLike = { getItem: () => null, setItem: () => {}, removeItem: () => { throw new Error('remove') } }
    expect(() => removeLegacyRecords(broken)).not.toThrow()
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

  test('rejects invalid settings enums', () => {
    const storage = new MemoryStorage()
    storage.setItem(LOCAL_STATE_KEYS.settings, JSON.stringify({ version: 1, value: { ...settings, appearancePreference: 'neon' } }))
    expect(loadSettings(storage)).toEqual(defaultLearnerSettings)
  })

  test('returns safe results if storage is unavailable or I/O fails', () => {
    const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }
    expect(loadSettings(broken)).toEqual(defaultLearnerSettings)
    expect(saveSettings(settings, broken)).toBe(false)
  })

  describe('progress records', () => {
    test('one record per form: counts per answer mode and direction, and a schedule per activity', () => {
      let totals = addAttempt(emptyProgress, attempt(1))
      totals = addAttempt(totals, { ...attempt(2, 'v1:one', false), challengeLevel: 'multiple-choice', direction: 'english-to-greek', recordedAt: '2026-01-02T00:00:00.000Z' })
      totals = addAttempt(totals, { ...attempt(3), recordedAt: '2026-01-03T00:00:00.000Z' })
      // The miss on day 2 set the run to 0, due on day 3; the right answer on day 3 starts run 1, due 3 days later.
      expect(totals).toEqual({
        forms: { 'v1:one': { c: { se: [2, 2], mg: [1, 0] }, s: { r: [1, day('2026-01-03T00:00:00.000Z') + 3] } } },
        lastAttemptId: 's1:3',
      })
    })

    test('each activity keeps its own schedule', () => {
      const totals = progressFrom([
        { ...attempt(1), challengeLevel: 'multiple-choice', direction: 'english-to-greek', activity: 'articles' },
        { ...attempt(2), challengeLevel: 'multiple-choice', direction: 'english-to-greek' },
        { ...attempt(3), activity: 'forms', correct: false },
      ])
      const today = day('2026-01-01T00:00:00.000Z')
      expect(totals.forms['v1:one'].s).toEqual({ a: [1, today + 3], r: [1, today + 3], f: [0, today + 1] })
    })

    test('a record must have counts no larger than answered and schedules of whole numbers', () => {
      expect(isFormProgress({ c: { se: [2, 1] }, s: { r: [1, 20000] } })).toBe(true)
      expect(isFormProgress({ c: {}, s: {} })).toBe(true)
      for (const bad of [
        { c: { se: [1, 2] }, s: {} },
        { c: { xe: [1, 1] }, s: {} },
        { c: { se: [1.5, 1] }, s: {} },
        { c: { se: [1, 1] } },
        { c: { se: [1, 1] }, s: { r: [1] } },
        { c: { se: [1, 1] }, s: { r: [-1, 20000] } },
        { c: { se: [1, 1] }, s: { zz: [1, 20000] } },
        { counts: { se: [1, 1] }, lastSeen: '2026-01-01T00:00:00.000Z', lastCorrect: true },
      ]) expect(isFormProgress(bad)).toBe(false)
    })

    test('counts every answer and the latest attempt ID', () => {
      const totals = progressFrom([attempt(1), attempt(2)])
      expect(answeredCount(totals)).toBe(2)
      expect(totals.lastAttemptId).toBe('s1:2')
    })

    test('preserves retained IDs across refreshes and safely omits removed IDs during reconciliation', () => {
      const retained = reconcileProgress(progressFrom([attempt(1), attempt(2, 'v1:two', false), attempt(3, 'removed')]), new Set(['v1:one', 'v1:two', 'v1:new']))
      expect(retained.forms).toEqual(progress.forms)
      expect(reconcileProgress(progress, new Set(['v1:one'])).forms).toEqual(progressFrom([attempt(1)]).forms)
    })
  })

  describe('saved reviews', () => {
    test('a compatible review is usable; one for removed forms or another selection is not', () => {
      expect(isUsableSession(session(), { validEntryIds: new Set(['v1:one', 'v1:two']), selection })).toBe(true)
      expect(isUsableSession(session(), { validEntryIds: new Set(['v1:one']) })).toBe(false)
      expect(isUsableSession(session(), { selection: { ...selection, challengeLevel: 'loose-answer' } })).toBe(false)
    })

    test('rejects a review whose fingerprint no longer matches its contents', () => {
      expect(isSavedSession({ ...session(), compatibilityFingerprint: 'v1-tampered' })).toBe(false)
    })

    test('rejects reviews that have no queue or a bad feedback value, and old versioned wrappers', () => {
      for (const bad of [{ ...session(), queue: null }, { ...session(), feedback: { correct: 'yes' } }, { ...session(), sessionId: '' }, { ...session(), eligibleEntryIds: ['v1:one', 'v1:one'] }, { version: 2, value: session() }, '{bad json']) {
        expect(isSavedSession(bad)).toBe(false)
      }
      expect(isSavedSession({ ...session(), feedback: { correct: true, selected: 'x' } })).toBe(true)
    })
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
      const totals = progressFrom([
        { ...attempt(1), challengeLevel: 'multiple-choice', direction: 'english-to-greek', activity: 'articles' },
        { ...attempt(2), challengeLevel: 'multiple-choice', direction: 'english-to-greek' },
      ])
      expect(totals.forms['v1:one'].c).toEqual({ amg: [1, 1], mg: [1, 1] })
      expect(answeredCount(totals)).toBe(2)
    })

    test('a session saved before activities existed keeps its fingerprint, so it still resumes', () => {
      const older: SavedSessionSelection = { selectedChapters: selection.selectedChapters, selectedWordTypes: selection.selectedWordTypes, challengeLevel: selection.challengeLevel, promptDirectionPreference: selection.promptDirectionPreference }
      expect(sessionCompatibilityFingerprint(['a'], { ...older, activity: 'recall' })).toBe(sessionCompatibilityFingerprint(['a'], older))
      expect(sessionCompatibilityFingerprint(['a'], { ...older, activity: 'articles' })).not.toBe(sessionCompatibilityFingerprint(['a'], older))
      const articles = { ...selection, activity: 'articles' as const }
      expect(isSavedSession({ ...session(), selection: articles, compatibilityFingerprint: sessionCompatibilityFingerprint(['v1:one', 'v1:two'], articles) })).toBe(true)
    })
  })
})
