import { describe, expect, test } from 'vitest'
import { dailyStudy, describeNext, dueForms } from './dailyStudy'
import { withSetAside, type FormProgress, type ProgressTotals, type ScheduleKey } from './localState'
import type { Schedule } from './schedule'
import { testEntry } from './test/vocabFixture'

const today = 20_807
/** A form with these schedules and no counts (the counts do not decide what is due). */
const form = (s: Partial<Record<ScheduleKey, Schedule>>): FormProgress => ({ c: {}, s })
const progressOf = (forms: Record<string, FormProgress>): ProgressTotals => ({ forms })
const pool = ['a', 'b', 'c', 'd', 'e'].map((id) => testEntry(id))
const all = new Set(pool.map((entry) => entry.id))
const ids = (entries: readonly { id: string }[]) => entries.map((entry) => entry.id)

describe('what is due', () => {
  test('a form is due in an activity on its due day and after, not before, and each activity is counted apart', () => {
    const progress = progressOf({
      a: form({ r: [1, today], f: [0, today - 3] }),
      b: form({ r: [2, today + 1] }),
      c: form({ f: [3, today - 1], t: [0, today] }),
    })
    expect(dailyStudy(progress, all, {}, today).due).toEqual([
      { activity: 'recall', count: 1 },
      { activity: 'forms', count: 2 },
      { activity: 'accent', count: 1 },
    ])
  })

  test('a form never answered in an activity is never due there; with no schedule at all, Daily Study is hidden', () => {
    expect(dailyStudy(progressOf({}), all, {}, today)).toEqual({ due: [], scheduled: false })
    expect(dailyStudy(progressOf({ a: form({ r: [1, today] }) }), all, {}, today).due).toEqual([{ activity: 'recall', count: 1 }])
  })

  test('a set-aside form is never due in that activity, and forms gone from the vocabulary are not counted', () => {
    const progress = progressOf({ a: form({ r: [0, today], f: [0, today] }), gone: form({ r: [0, today] }) })
    const aside = withSetAside({}, 'recall', 'a', true)
    expect(dailyStudy(progress, all, aside, today).due).toEqual([{ activity: 'forms', count: 1 }])
    expect(ids(dueForms(pool, progress, 'recall', aside, today))).toEqual([])
    // Only set-aside forms are scheduled: as if there were no schedule.
    expect(dailyStudy(progressOf({ a: form({ r: [0, today] }) }), all, aside, today)).toEqual({ due: [], scheduled: false })
  })

  test('with nothing due, it says when the next forms are', () => {
    const progress = progressOf({ a: form({ r: [1, today + 1], f: [1, today + 1] }), b: form({ r: [2, today + 5] }), c: form({ r: [3, today + 1] }) })
    const daily = dailyStudy(progress, all, {}, today)
    expect(daily).toEqual({ due: [], scheduled: true, next: { day: today + 1, count: 3 } })
    expect(describeNext(daily.next!, today)).toBe('3 due tomorrow')
    expect(describeNext({ day: today + 5, count: 1 }, today)).toBe('1 due in 5 days')
    // Something due today: no next.
    expect(dailyStudy(progressOf({ a: form({ r: [1, today] }), b: form({ r: [1, today + 1] }) }), all, {}, today).next).toBeUndefined()
  })
})

describe('the forms of a Daily Study review', () => {
  test('most overdue first; ties go to the shorter run, then the order of the pool', () => {
    const progress = progressOf({
      a: form({ r: [2, today] }),
      b: form({ r: [0, today - 4] }),
      c: form({ r: [1, today] }),
      d: form({ r: [2, today] }),
      e: form({ r: [1, today + 1] }),
    })
    expect(ids(dueForms(pool, progress, 'recall', {}, today))).toEqual(['b', 'c', 'a', 'd'])
  })

  test('only forms of the pool, in the chosen activity', () => {
    const progress = progressOf({ a: form({ f: [0, today] }), b: form({ r: [0, today] }), z: form({ r: [0, today] }) })
    expect(ids(dueForms(pool, progress, 'recall', {}, today))).toEqual(['b'])
    expect(ids(dueForms(pool, progress, 'forms', {}, today))).toEqual(['a'])
  })
})
