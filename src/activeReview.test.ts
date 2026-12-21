/* eslint-disable @typescript-eslint/no-explicit-any -- tests edit untyped saved JSON on purpose */
import { describe, expect, test, vi } from 'vitest'
import { advanceActiveReview, answeredCount as answeredInReview, canCountAsCorrect, countAsCorrect, hasResumableReview, isFinished, resumeActiveReview, startActiveReview, startFocusedReview, startMissedReview, submitActiveReview, type ActiveReview, type ReviewContext } from './activeReview'
import { learnerStoreFrom } from './learnerStore'
import { answeredCount, defaultLearnerSettings, totalsKey, type LearnerSettings, type SavedSession } from './localState'
import { localDay } from './schedule'
import { MemoryDatabase } from './test/memoryDatabase'
import { testEntry } from './test/vocabFixture'
import type { PartOfSpeech } from './vocab/grammar'
import type { VocabularyEntry } from './vocabulary'

const entry = (id: string, pos: PartOfSpeech = 'noun'): VocabularyEntry => testEntry(id, { pos })
const entries = ['a', 'b', 'c', 'd', 'e'].map((id, index) => entry(id, index % 2 ? 'verb' : 'noun'))
const settings = (overrides: Partial<LearnerSettings> = {}): LearnerSettings => ({ ...defaultLearnerSettings, challengeLevel: 'strict-answer', promptDirectionPreference: 'random', ...overrides })

type TestContext = { -readonly [K in keyof ReviewContext]: ReviewContext[K] }
const databases = new WeakMap<TestContext, MemoryDatabase | undefined>()

/** A review context over an in-memory database; `database: null` runs with no database at all. */
function setup(options: { database?: MemoryDatabase | null; onSaved?: (ok: boolean) => void } = {}) {
  let draws = 0
  let tick = 0
  const database = options.database === null ? undefined : (options.database ?? new MemoryDatabase())
  const context: TestContext = {
    store: learnerStoreFrom(database, { forms: {}, session: undefined }),
    random: () => { draws += 1; return (draws * 0.6180339887) % 1 },
    now: () => new Date(Date.UTC(2026, 0, 1, 0, 0, tick++)),
    createSessionId: (() => { let n = 0; return () => `session-${++n}` })(),
    ...(options.onSaved ? { onSaved: options.onSaved } : {}),
  }
  databases.set(context, database)
  return { database: database!, context, draws: () => draws }
}
/** The saved review as stored, to edit as a damaged record would be. */
const savedCopy = (database: MemoryDatabase) => structuredClone(database.session) as Record<string, any>
const savedSession = (database: MemoryDatabase) => database.session as SavedSession | undefined
const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0))
const start = (context: ReviewContext, level: LearnerSettings = settings()) => {
  const active = startActiveReview(entries, level, context)
  if (!active) throw new Error('Expected a session')
  return active
}
/** A relaunch: a new store reads what the database holds, and the review goes on with it. */
const restore = (context: TestContext, pool = entries) => {
  const database = databases.get(context)
  context.store = learnerStoreFrom(database, database?.state() ?? { forms: {}, session: undefined })
  return resumeActiveReview(pool, { ...context, random: () => { throw new Error('restore must not use random') } })
}
const answer = (active: ActiveReview, correct: boolean, context: ReviewContext) => submitActiveReview(active, { correct }, context)

describe('review length, results and practising what was missed', () => {
  const many = Array.from({ length: 12 }, (_, index) => entry(`w${index}`))
  /** Answers the prompt on screen and moves on, unless the review has finished. */
  const step = (active: ActiveReview, correct: boolean, context: ReviewContext) => {
    const answered = answer(active, correct, context)
    return isFinished(answered) ? answered : advanceActiveReview(answered, context)!
  }

  test('a review has the session length, capped at the forms it can use, and finishes after that many answers', () => {
    const { context } = setup()
    expect(startActiveReview(many, settings({ sessionLength: 10 }), context)!.limit).toBe(10)
    expect(startActiveReview(entries, settings({ sessionLength: 10 }), context)!.limit).toBe(5)
    expect(startActiveReview(entries, settings({ sessionLength: 0 }), context)!.limit).toBeUndefined()

    let active = startActiveReview(entries, settings({ sessionLength: 10 }), context)!
    expect(answeredInReview(active)).toBe(0)
    for (let index = 1; index <= 5; index += 1) {
      active = answer(active, true, context)
      expect(answeredInReview(active)).toBe(index)
      expect(isFinished(active)).toBe(index === 5)
      if (index < 5) active = advanceActiveReview(active, context)!
    }
  })

  test('results count first answers right, and list each missed entry once, in the order it was first missed', () => {
    const { context } = setup()
    let active = startActiveReview(entries, settings({ sessionLength: 0 }), context)!
    const firstMissed = active.prompt.entry.id
    active = step(active, false, context)
    active = step(active, true, context)
    const secondMissed = active.prompt.entry.id
    active = step(active, false, context)
    expect(active.results).toEqual({ correct: 1, missed: [firstMissed, secondMissed] })
    // A missed entry that comes back and is missed again is listed once.
    while (active.prompt.entry.id !== firstMissed) active = step(active, true, context)
    active = answer(active, false, context)
    expect(active.results.missed).toEqual([firstMissed, secondMissed])
  })

  test('the limit, results and queue survive a reload; a review saved before reviews had a length resumes with no limit', () => {
    const { context, database } = setup()
    let active = startActiveReview(entries, settings({ sessionLength: 10 }), context)!
    active = step(active, false, context)
    active = answer(active, true, context)
    const restored = restore(context)!
    expect(restored).toMatchObject({ limit: 5, results: active.results, feedback: { correct: true } })
    expect(answeredInReview(restored)).toBe(2)

    const stored = savedCopy(database)
    delete stored.limit
    delete stored.results
    database.session = stored
    const older = restore(context)!
    expect(older.limit).toBeUndefined()
    expect(older.results).toEqual({ correct: 0, missed: [] })
    expect(answeredInReview(older)).toBe(2)
  })

  test.each([
    ['a missed entry outside the review', (value: any) => { value.results.missed = ['elsewhere'] }],
    ['a negative count', (value: any) => { value.results.correct = -1 }],
    ['a limit of 0', (value: any) => { value.limit = 0 }],
    ['an empty queue', (value: any) => { value.queueEntryIds = [] }],
    ['a queue entry outside the review', (value: any) => { value.queueEntryIds = ['elsewhere'] }],
  ])('a saved review with %s is discarded', (_name, change) => {
    const { context, database } = setup()
    step(startActiveReview(entries, settings({ sessionLength: 10 }), context)!, false, context)
    const stored = savedCopy(database)
    change(stored)
    database.session = stored
    expect(restore(context)).toBeUndefined()
    expect(database.session).toBeUndefined()
  })

  test('practising what was missed draws only those forms, once each, with the whole review behind its choices', () => {
    const { context } = setup()
    let done = startActiveReview(entries, settings({ sessionLength: 10, challengeLevel: 'multiple-choice' }), context)!
    for (let index = 0; index < 5; index += 1) done = step(done, index < 3, context)
    expect(isFinished(done)).toBe(true)
    const missed = done.results.missed
    expect(missed).toHaveLength(2)

    let again = startMissedReview(done, entries, context)!
    expect(again).toMatchObject({ limit: 2, queueEntryIds: missed, eligibleEntryIds: done.eligibleEntryIds, selection: done.selection, results: { correct: 0, missed: [] } })
    const shown: string[] = []
    for (let index = 0; index < 2; index += 1) {
      shown.push(again.prompt.entry.id)
      // Two wrong choices come from the whole review; the two missed forms alone could not supply them.
      expect(again.prompt.multipleChoice?.status).toBe('available')
      if (index === 1) expect(restore(context)).toMatchObject({ queueEntryIds: missed, limit: 2 })
      again = step(again, true, context)
    }
    expect(shown.sort()).toEqual([...missed].sort())
    expect(isFinished(again)).toBe(true)

    // Nothing missed, or a missed form gone from the vocabulary: nothing to practise.
    expect(startMissedReview(again, entries, context)).toBeUndefined()
    expect(startMissedReview(done, entries.filter(item => item.id !== missed[0]), context)).toBeUndefined()
  })
})

describe('set-aside forms, Weak words and Problem words', () => {
  const many = Array.from({ length: 12 }, (_, index) => entry(`w${index}`))
  /** Every form a review shows before it ends, answering each right. */
  const shownIn = (active: ActiveReview, context: ReviewContext) => {
    const shown: string[] = []
    for (;;) {
      shown.push(active.prompt.entry.id)
      active = answer(active, true, context)
      if (isFinished(active)) return shown
      active = advanceActiveReview(active, context)!
    }
  }

  test('a set-aside form is left out of the queue, but still decides wrong choices', () => {
    const { context } = setup()
    const queue = many.filter(item => item.id !== 'w0')
    const active = startActiveReview(many, settings({ sessionLength: 0, challengeLevel: 'multiple-choice' }), context, many, queue)!
    expect(active.limit).toBeUndefined()
    expect(active.eligibleEntryIds).toEqual(many.map(item => item.id))
    expect(active.queueEntryIds).toEqual(queue.map(item => item.id))
    // A pass through the queue never shows the set-aside form.
    let current = active
    const shown = new Set<string>()
    for (let index = 0; index < queue.length; index += 1) {
      shown.add(current.prompt.entry.id)
      current = advanceActiveReview(answer(current, true, context), context)!
    }
    expect(shown.has('w0')).toBe(false)
    expect(shown.size).toBe(queue.length)
    // With nothing set aside the queue is the whole pool, as before.
    expect(startActiveReview(many, settings(), context, many, many)!.queueEntryIds).toBeUndefined()
    // The length is capped at the forms the queue has.
    expect(startActiveReview(entries, settings({ sessionLength: 10 }), context, entries, entries.slice(0, 2))!.limit).toBe(2)
    expect(startActiveReview(entries, settings(), context, entries, [])).toBeUndefined()
  })

  test('a focused review draws only its forms, once each, graded against the whole pool', () => {
    const { context } = setup()
    const weak = [many[3], many[7], many[9]]
    const active = startFocusedReview(many, weak, settings({ sessionLength: 20, challengeLevel: 'multiple-choice' }), context)!
    expect(active).toMatchObject({ limit: 3, queueEntryIds: ['w3', 'w7', 'w9'], eligibleEntryIds: many.map(item => item.id) })
    expect(active.prompt.multipleChoice?.status).toBe('available')
    expect(shownIn(active, context).sort()).toEqual(['w3', 'w7', 'w9'])
    // A resumed focused review keeps its queue.
    const again = startFocusedReview(many, weak, settings(), context)!
    expect(restore(context, many)).toMatchObject({ sessionId: again.sessionId, queueEntryIds: ['w3', 'w7', 'w9'], limit: 3 })
  })

  test('forms the pool cannot use are left out of a focused review; with none left, nothing starts', () => {
    const { context } = setup()
    const active = startFocusedReview(entries, [entries[1], entry('elsewhere')], settings(), context)!
    expect(active.queueEntryIds).toEqual([entries[1].id])
    expect(startFocusedReview(entries, [entry('elsewhere')], settings(), context)).toBeUndefined()
  })
})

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
    const { context, database } = setup()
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
    expect(answeredCount(database.progress())).toBe(1)
    expect(answered.session.getQueueState().pendingReintroductions).toHaveLength(1)
  })

  test('records exactly one progress record per displayed prompt, whatever happens afterwards', () => {
    const { context, database } = setup()
    const first = start(context)
    const answered = answer(first, false, context)
    answer(answered, true, context)
    answer(first, true, context) // a stale click on the same prompt
    restore(context)
    const remounted = restore(context)!
    answer(remounted, true, context)

    // A miss: the run is 0 and the form is due the next day.
    const day = localDay(new Date('2026-01-01T00:00:00.000Z'))
    expect(database.progress()).toEqual({
      forms: { [first.prompt.entry.id]: { c: { [totalsKey('strict-answer', first.prompt.direction)]: [1, 0] }, s: { r: [0, day + 1] } } },
      lastAttemptId: 'session-1:1',
    })
  })

  test('does not record an answer for a prompt that the queue already recorded', () => {
    const { context, database } = setup()
    const first = start(context)
    first.session.recordAnswer(first.prompt, 'correct') // the engine has the answer; progress does not
    answer(first, false, context)
    // Progress still has one record, and the queue is not scheduled twice.
    expect(answeredCount(database.progress())).toBe(1)
    expect(first.session.getQueueState().pendingReintroductions).toHaveLength(0)
  })

  test('creates distinct attempts and records for reintroduced prompts', () => {
    const { context, database } = setup()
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
    const progress = database.progress()
    expect(answeredCount(progress, missed)).toBe(2)
    expect(answeredCount(progress)).toBe(seen.length + 1)
    expect(progress.lastAttemptId).toBe(`session-1:${active.prompt.attempt}`)
  })

  test('an incorrect answer updates both progress and queue scheduling; a correct one does not schedule', () => {
    const { context, database } = setup()
    const wrong = answer(start(context), false, context)
    expect(database.forms[wrong.prompt.entry.id].s.r?.[0]).toBe(0)
    expect(wrong.session.getQueueState().pendingReintroductions).toEqual([{ entryId: wrong.prompt.entry.id, dueAttempt: expect.any(Number), missStreak: 1 }])
    expect(savedSession(database)?.feedback).toEqual({ correct: false })

    const second = setup()
    const right = answer(start(second.context), true, second.context)
    expect(second.database.forms[right.prompt.entry.id].s.r?.[0]).toBe(1)
    expect(right.session.getQueueState().pendingReintroductions).toEqual([])
  })

  test('persists after start, after submit, and after advancing', () => {
    const { context, database } = setup()
    const first = start(context)
    expect(savedSession(database)?.feedback).toBeUndefined()
    const answered = answer(first, true, context)
    expect(savedSession(database)?.feedback).toEqual({ correct: true })
    advanceActiveReview(answered, context)
    expect(savedSession(database)?.feedback).toBeUndefined()
    expect(restore(context)?.prompt.attempt).toBe(2)
  })

  test('starting a new session replaces only the saved session', () => {
    const { context, database } = setup()
    answer(start(context), false, context)
    const progressBefore = structuredClone(database.progress())
    const second = start(context)
    expect(second.sessionId).toBe('session-2')
    expect(savedSession(database)?.sessionId).toBe('session-2')
    expect(database.progress()).toEqual(progressBefore)
  })

  describe('discards saved state that is not valid', () => {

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

    const cases: Record<string, (database: MemoryDatabase) => void> = {
      'text instead of a record': (database) => { database.session = '{nope' },
      'a versioned wrapper': (database) => { database.session = { version: 2, value: savedCopy(database) } },
      'a missing session id': (database) => { const record = savedCopy(database); delete record.sessionId; database.session = record },
      'a changed fingerprint': (database) => { const record = savedCopy(database); record.compatibilityFingerprint = 'v1-bad'; database.session = record },
      'a corrupt queue': (database) => { const record = savedCopy(database); record.queue = { version: 1 }; database.session = record },
      'a queue with a wrong attempt': (database) => { const record = savedCopy(database); record.queue.currentPrompt.attempt = 9; database.session = record },
      'feedback without a recorded answer': (database) => { const record = savedCopy(database); record.feedback = { correct: true }; database.session = record },
    }
    for (const [name, corrupt] of Object.entries(cases)) {
      test(`discards ${name}`, () => {
        const { context, database } = setup()
        start(context)
        corrupt(database)
        expect(restore(context)).toBeUndefined()
        expect(database.session).toBeUndefined()
      })
    }

    test('discards answered feedback that does not match the choices', () => {
      const { context, database } = setup()
      const level = settings({ challengeLevel: 'multiple-choice' })
      const active = start(context, level)
      answer(active, false, context)
      const record = savedCopy(database)
      record.feedback = { correct: false, selected: 'not a choice' }
      database.session = record
      expect(restore(context)).toBeUndefined()
    })

    test('discards a session when a required entry is missing from the vocabulary', () => {
      const { context, database } = setup()
      start(context)
      expect(restore(context, entries.slice(1))).toBeUndefined()
      expect(database.session).toBeUndefined()
    })

    test('keeps a session when the current settings differ, because it carries its own selection', () => {
      const { context, database } = setup()
      const active = start(context)
      // Restoring reads no settings: the saved review has its own selection.
      const restored = restore(context)!
      expect(restored.prompt).toEqual(active.prompt)
      expect(restored.selection.challengeLevel).toBe('strict-answer')
      expect(savedSession(database)).toBeDefined()
    })

    test('resume uses the saved selection, and checking for a resumable session never changes storage', () => {
      const { context, database } = setup()
      const active = start(context)
      const before = JSON.stringify(database.session)
      const writes = database.writes
      expect(hasResumableReview(entries, context)).toBe(true)
      expect(hasResumableReview(entries.slice(1), context)).toBe(false)
      expect(JSON.stringify(database.session)).toBe(before)
      expect(database.writes).toBe(writes)
      expect(resumeActiveReview(entries, context)!.prompt).toEqual(active.prompt)
      expect(resumeActiveReview(entries.slice(1), context)).toBeUndefined()
      expect(database.session).toBeUndefined()
    })

    test('returns nothing and does not fail when there is no saved session', () => {
      const { context } = setup()
      expect(restore(context)).toBeUndefined()
    })
  })

  describe('storage failures', () => {
    test('leaves review usable when every write fails, and reports each failed save', async () => {
      const failing = new MemoryDatabase()
      failing.failWrites = true
      const onSaved = vi.fn()
      const { context } = setup({ database: failing, onSaved })
      const first = start(context)
      const answered = answer(first, false, context)
      expect(answered.feedback).toEqual({ correct: false })
      const second = advanceActiveReview(answered, context)
      expect(second?.prompt.attempt).toBe(2)
      await settled()
      expect(onSaved.mock.calls).toEqual([[false], [false], [false]])
      expect(restore(context)).toBeUndefined()
    })

    test('works with no database at all', () => {
      const { context } = setup({ database: null })
      const first = start(context)
      expect(answer(first, true, context).feedback).toEqual({ correct: true })
      expect(answeredCount(context.store.progress)).toBe(1)
    })

    test('an answer and its review are saved together; one that could not be saved goes with the next', async () => {
      const onSaved = vi.fn()
      const { context, database } = setup({ onSaved })
      const first = start(context)
      database.failWrites = true
      const answered = answer(first, true, context)
      expect(database.progress()).toEqual({ forms: {} })
      expect(savedSession(database)?.feedback).toBeUndefined()
      await settled() // the failed write reports back before the next tap
      database.failWrites = false
      const next = advanceActiveReview(answered, context)!
      answer(next, false, context)
      await settled()
      // Start, the failed answer, the move on and the second answer: only the failed answer reports false.
      expect(onSaved.mock.calls.map(([ok]) => ok).sort()).toEqual([false, true, true, true])
      expect(answeredCount(database.progress())).toBe(2)
      expect(savedSession(database)?.feedback).toEqual({ correct: false })
    })
  })
})

describe('Count as correct', () => {
  test('a wrong answer counted as correct leaves results, progress and the queue as a right answer would', async () => {
    const wrong = setup()
    const right = setup()
    const shown = start(wrong.context)
    const answered = answer(shown, false, wrong.context)
    expect(answered.session.getQueueState().pendingReintroductions).toHaveLength(1)
    expect(canCountAsCorrect(answered)).toBe(true)

    const counted = countAsCorrect(answered, wrong.context)
    expect(counted.feedback).toEqual({ correct: false, counted: true })
    expect(counted.results).toEqual({ correct: 1, missed: [] })
    expect(counted.session.getQueueState().pendingReintroductions).toEqual([])
    expect(canCountAsCorrect(counted)).toBe(false)
    // A second use changes nothing.
    expect(countAsCorrect(counted, wrong.context)).toBe(counted)

    const rightAnswer = answer(start(right.context), true, right.context)
    expect(rightAnswer.prompt.entry.id).toBe(shown.prompt.entry.id)
    expect(wrong.context.store.progress.forms[shown.prompt.entry.id]).toEqual(right.context.store.progress.forms[shown.prompt.entry.id])

    // After a reload the feedback still says it was counted, and cannot be counted again.
    await settled()
    expect(savedSession(wrong.database)!.feedback).toEqual({ correct: false, counted: true })
    const restored = restore(wrong.context)!
    expect(restored.feedback).toEqual({ correct: false, counted: true })
    expect(restored.results).toEqual({ correct: 1, missed: [] })
    expect(canCountAsCorrect(restored)).toBe(false)
    expect(wrong.database.forms[shown.prompt.entry.id]).toEqual(right.context.store.progress.forms[shown.prompt.entry.id])
  })

  test('a form missed earlier in the review stays in its missed list', () => {
    const { context } = setup()
    const solo = [entry('only')]
    let active = startActiveReview(solo, settings(), context)!
    active = advanceActiveReview(answer(active, false, context), context)!
    expect(active.prompt.entry.id).toBe('only')
    const counted = countAsCorrect(answer(active, false, context), context)
    expect(counted.results).toEqual({ correct: 1, missed: ['only'] })
  })

  test('is not offered for a right answer, before an answer, or after a reload', () => {
    const { context } = setup()
    const shown = start(context)
    expect(canCountAsCorrect(shown)).toBe(false)
    expect(canCountAsCorrect(answer(shown, true, context))).toBe(false)
    const other = setup()
    answer(start(other.context), false, other.context)
    expect(canCountAsCorrect(restore(other.context)!)).toBe(false)
  })
})
