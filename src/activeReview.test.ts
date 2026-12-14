/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit untyped saved JSON on purpose */
import { describe, expect, test } from 'vitest'
import { advanceActiveReview, hasResumableReview, resumeActiveReview, startActiveReview, submitActiveReview, type ActiveReview, type ReviewContext } from './activeReview'
import { LOCAL_STATE_KEYS, answeredCount, defaultLearnerSettings, emptyProgress, loadProgress, loadSavedSession, loadSettings, saveProgress, saveSettings, totalsKey, type LearnerSettings, type StorageLike } from './localState'
import { testEntry } from './test/vocabFixture'
import type { PartOfSpeech } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  getItem(key: string) { return this.values.get(key) ?? null }
  setItem(key: string, value: string) { this.values.set(key, value) }
  removeItem(key: string) { this.values.delete(key) }
}

const entry = (id: string, pos: PartOfSpeech = 'noun'): VocabularyEntry => testEntry(id, { pos })
const entries = ['a', 'b', 'c', 'd', 'e'].map((id, index) => entry(id, index % 2 ? 'verb' : 'noun'))
const settings = (overrides: Partial<LearnerSettings> = {}): LearnerSettings => ({ ...defaultLearnerSettings, challengeLevel: 'strict-answer', promptDirectionPreference: 'random', ...overrides })

function setup(overrides: Partial<ReviewContext> = {}) {
  let draws = 0
  let tick = 0
  const storage = new MemoryStorage()
  const context: ReviewContext = {
    storage,
    random: () => { draws += 1; return (draws * 0.6180339887) % 1 },
    now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)),
    createSessionId: (() => { let n = 0; return () => `session-${++n}` })(),
    ...overrides,
  }
  return { storage, context, draws: () => draws }
}
const start = (context: ReviewContext, level: LearnerSettings = settings()) => {
  const active = startActiveReview(entries, level, context)
  if (!active) throw new Error('Expected a session')
  return active
}
const restore = (context: ReviewContext, pool = entries) => resumeActiveReview(pool, { ...context, random: () => { throw new Error('restore must not use random') } })
const answer = (active: ActiveReview, correct: boolean, context: ReviewContext) => submitActiveReview(active, { correct }, context)

describe('active review persistence', () => {
  test('restores an unanswered typed prompt with the same entry, direction, answer, attempt, and queue state', () => {
    const { context } = setup()
    let active = start(context)
    active = advanceActiveReview(answer(active, false, context), context)!
    const restored = restore(context)!

    expect(restored.prompt).toEqual(active.prompt)
    expect(restored.prompt.attempt).toBe(2)
    expect(restored.sessionId).toBe(active.sessionId)
    expect(restored.feedback).toBeUndefined()
    expect(restored.session.snapshot()).toEqual(active.session.snapshot())
    expect(restored.session.getQueueState()).toEqual(active.session.getQueueState())
  })

  test('restores multiple choice with the same choices in the same order, without reshuffling', () => {
    const { context } = setup()
    const active = start(context, settings({ challengeLevel: 'multiple-choice' }))
    const choices = active.prompt.multipleChoice
    expect(choices?.status).toBe('available')
    const restored = restore(context)!
    expect(restored.prompt.multipleChoice).toEqual(choices)
    expect(restored.prompt).toEqual(active.prompt)
  })

  test('restores an answered prompt with its feedback and does not create a second record', () => {
    const { context, storage } = setup()
    const level = settings({ challengeLevel: 'multiple-choice' })
    const first = start(context, level)
    if (first.prompt.multipleChoice?.status !== 'available') throw new Error('Expected choices')
    const wrong = first.prompt.multipleChoice.choices.find((item) => !item.isCorrect)!
    const answered = submitActiveReview(first, { correct: false, selected: wrong.text }, context)

    const restored = restore(context)!
    expect(restored.prompt).toEqual(first.prompt)
    expect(restored.feedback).toEqual({ correct: false, selected: wrong.text })
    // A later click on the restored prompt changes nothing.
    expect(submitActiveReview(restored, { correct: true }, context)).toBe(restored)
    expect(restored.session.recordAnswer(restored.prompt, 'correct')).toEqual({ status: 'ignored', reason: 'already-recorded' })
    expect(answeredCount(loadProgress(storage))).toBe(1)
    expect(answered.session.getQueueState().pendingReintroductions).toHaveLength(1)
  })

  test('records exactly one progress record per displayed prompt, whatever happens afterwards', () => {
    const { context, storage } = setup()
    const first = start(context)
    const answered = answer(first, false, context)
    answer(answered, true, context)
    answer(first, true, context) // a stale click on the same prompt
    restore(context)
    const remounted = restore(context)!
    answer(remounted, true, context)

    expect(loadProgress(storage)).toEqual({
      forms: { [first.prompt.entry.id]: { counts: { [totalsKey('strict-answer', first.prompt.direction)]: [1, 0] }, lastSeen: '2026-01-01T00:00:00.000Z', lastCorrect: false } },
      lastAttemptId: 'session-1:1',
    })
  })

  test('does not record an answer for a prompt that the queue already recorded', () => {
    const { context, storage } = setup()
    const first = start(context)
    first.session.recordAnswer(first.prompt, 'correct') // the engine has the answer; progress does not
    answer(first, false, context)
    // Progress still has one record, and the queue is not scheduled twice.
    expect(answeredCount(loadProgress(storage))).toBe(1)
    expect(first.session.getQueueState().pendingReintroductions).toHaveLength(0)
  })

  test('creates distinct attempts and records for reintroduced prompts', () => {
    const { context, storage } = setup()
    let active = start(context)
    const missed = active.prompt.entry.id
    active = answer(active, false, context)
    const seen: string[] = []
    for (let step = 0; step < 12 && !(active.prompt.source === 'reintroduced'); step += 1) {
      active = advanceActiveReview(active, context)!
      seen.push(active.prompt.attempt.toString())
      active = answer(active, true, context)
    }
    expect(active.prompt.source).toBe('reintroduced')
    expect(active.prompt.entry.id).toBe(missed)
    // The missed prompt and its reintroduction are two attempts, both counted.
    const progress = loadProgress(storage)
    expect(answeredCount(progress, missed)).toBe(2)
    expect(answeredCount(progress)).toBe(seen.length + 1)
    expect(progress.lastAttemptId).toBe(`session-1:${active.prompt.attempt}`)
  })

  test('an incorrect answer updates both progress and queue scheduling; a correct one does not schedule', () => {
    const { context, storage } = setup()
    const wrong = answer(start(context), false, context)
    expect(loadProgress(storage).forms[wrong.prompt.entry.id].lastCorrect).toBe(false)
    expect(wrong.session.getQueueState().pendingReintroductions).toEqual([{ entryId: wrong.prompt.entry.id, dueAttempt: expect.any(Number), missStreak: 1 }])
    expect(loadSavedSession({}, storage)?.feedback).toEqual({ correct: false })

    const second = setup()
    const right = answer(start(second.context), true, second.context)
    expect(loadProgress(second.storage).forms[right.prompt.entry.id].lastCorrect).toBe(true)
    expect(right.session.getQueueState().pendingReintroductions).toEqual([])
  })

  test('persists after start, after submit, and after advancing', () => {
    const { context, storage } = setup()
    const first = start(context)
    expect(loadSavedSession({}, storage)?.feedback).toBeUndefined()
    const answered = answer(first, true, context)
    expect(loadSavedSession({}, storage)?.feedback).toEqual({ correct: true })
    advanceActiveReview(answered, context)
    expect(loadSavedSession({}, storage)?.feedback).toBeUndefined()
    expect(restore(context)?.prompt.attempt).toBe(2)
  })

  test('starting a new session replaces only the saved session', () => {
    const { context, storage } = setup()
    saveSettings(settings({ appearancePreference: 'dark' }), storage)
    answer(start(context), false, context)
    const progressBefore = loadProgress(storage)
    const second = start(context)
    expect(second.sessionId).toBe('session-2')
    expect(loadSavedSession({}, storage)?.sessionId).toBe('session-2')
    expect(loadProgress(storage)).toEqual(progressBefore)
    expect(loadSettings(storage).appearancePreference).toBe('dark')
  })

  describe('discards saved state that is not valid', () => {
    const savedValue = (storage: MemoryStorage) => JSON.parse(storage.getItem(LOCAL_STATE_KEYS.savedSession)!) as { version: number; value: Record<string, any> }
    const write = (storage: MemoryStorage, record: unknown) => storage.setItem(LOCAL_STATE_KEYS.savedSession, JSON.stringify(record))

    test('restores a compatible session', () => {
      const { context } = setup()
      start(context)
      expect(restore(context)).toBeDefined()
    })

    test('keeps restoring when the CSV only gains rows', () => {
      const { context } = setup()
      const active = start(context)
      const restored = restore(context, [...entries, entry('new')])!
      expect(restored.eligibleEntryIds).toEqual(active.eligibleEntryIds)
      expect(restored.prompt).toEqual(active.prompt)
    })

    const cases: Record<string, (storage: MemoryStorage) => void> = {
      'corrupt JSON': (storage) => storage.setItem(LOCAL_STATE_KEYS.savedSession, '{nope'),
      'an obsolete schema version': (storage) => write(storage, { ...savedValue(storage), version: 1 }),
      'an unknown schema version': (storage) => write(storage, { ...savedValue(storage), version: 99 }),
      'a changed fingerprint': (storage) => { const record = savedValue(storage); record.value.compatibilityFingerprint = 'v1-bad'; write(storage, record) },
      'a corrupt queue': (storage) => { const record = savedValue(storage); record.value.queue = { version: 1 }; write(storage, record) },
      'a queue with a wrong attempt': (storage) => { const record = savedValue(storage); record.value.queue.currentPrompt.attempt = 9; write(storage, record) },
      'feedback without a recorded answer': (storage) => { const record = savedValue(storage); record.value.feedback = { correct: true }; write(storage, record) },
    }
    for (const [name, corrupt] of Object.entries(cases)) {
      test(`discards ${name}`, () => {
        const { context, storage } = setup()
        start(context)
        corrupt(storage)
        expect(restore(context)).toBeUndefined()
        expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBeNull()
      })
    }

    test('discards answered feedback that does not match the choices', () => {
      const { context, storage } = setup()
      const level = settings({ challengeLevel: 'multiple-choice' })
      const active = start(context, level)
      answer(active, false, context)
      const record = savedValue(storage)
      record.value.feedback = { correct: false, selected: 'not a choice' }
      write(storage, record)
      expect(restore(context)).toBeUndefined()
    })

    test('discards a session when a required entry is missing from the vocabulary', () => {
      const { context, storage } = setup()
      start(context)
      expect(restore(context, entries.slice(1))).toBeUndefined()
      expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBeNull()
    })

    test('keeps a session when the current settings differ, because it carries its own selection', () => {
      const { context, storage } = setup()
      const active = start(context)
      saveSettings(settings({ challengeLevel: 'loose-answer', selectedChapters: ['One'] }), storage)
      const restored = restore(context)!
      expect(restored.prompt).toEqual(active.prompt)
      expect(restored.selection.challengeLevel).toBe('strict-answer')
      expect(loadSavedSession({}, storage)).toBeDefined()
    })

    test('resume uses the saved selection, and checking for a resumable session never changes storage', () => {
      const { context, storage } = setup()
      const active = start(context)
      const before = storage.getItem(LOCAL_STATE_KEYS.savedSession)
      expect(hasResumableReview(entries, context)).toBe(true)
      expect(hasResumableReview(entries.slice(1), context)).toBe(false)
      expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBe(before)
      expect(resumeActiveReview(entries, context)!.prompt).toEqual(active.prompt)
      expect(resumeActiveReview(entries.slice(1), context)).toBeUndefined()
      expect(storage.getItem(LOCAL_STATE_KEYS.savedSession)).toBeNull()
    })

    test('returns nothing and does not fail when there is no saved session', () => {
      const { context } = setup()
      expect(restore(context)).toBeUndefined()
    })
  })

  describe('storage failures', () => {
    const broken: StorageLike = { getItem: () => { throw new Error('read') }, setItem: () => { throw new Error('write') }, removeItem: () => { throw new Error('remove') } }

    test('leaves review usable when every read and write fails', () => {
      const { context } = setup({ storage: broken })
      const first = start(context)
      const answered = answer(first, false, context)
      expect(answered.feedback).toEqual({ correct: false })
      const second = advanceActiveReview(answered, context)
      expect(second?.prompt.attempt).toBe(2)
      expect(restore(context)).toBeUndefined()
    })

    test('works with no storage at all', () => {
      const { context } = setup({ storage: undefined })
      const first = startActiveReview(entries, settings(), { ...context, storage: undefined })
      expect(first).toBeDefined()
    })

    test('keeps earlier progress when only the session write fails', () => {
      const { context, storage } = setup()
      saveProgress(emptyProgress, storage)
      const failing: StorageLike = { getItem: (key) => storage.getItem(key), removeItem: (key) => storage.removeItem(key), setItem: (key, value) => { if (key === LOCAL_STATE_KEYS.savedSession) throw new Error('quota'); storage.setItem(key, value) } }
      const failingContext = { ...context, storage: failing }
      const active = startActiveReview(entries, settings(), failingContext)!
      answer(active, true, failingContext)
      expect(answeredCount(loadProgress(storage))).toBe(1)
    })
  })
})
