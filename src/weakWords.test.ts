import { describe, expect, test } from 'vitest'
import { isSetAside, retainSetAside, withSetAside, type Activity, type AttemptRecord } from './localState'
import { progressFrom as progressOf } from './test/progress'
import { testEntry } from './test/vocabFixture'
import { activityCounts, isProblem, problemWords, queueable, weakForms, weakScore } from './weakWords'

let n = 0
/** One first answer to `entryId` in `activity`, on day `day` of January 2026. */
const answer = (entryId: string, correct: boolean, activity: Activity = 'recall', challengeLevel: AttemptRecord['challengeLevel'] = 'loose-answer', day = 1): AttemptRecord => ({
  attemptId: `s:${++n}`, sessionId: 's', entryId, recordedAt: `2026-01-${String(day).padStart(2, '0')}T12:00:00.000Z`, correct,
  challengeLevel, direction: 'english-to-greek', source: 'normal-cycle', ...(activity === 'recall' ? {} : { activity }),
})
/** `right` right answers and `wrong` wrong ones, wrong first. */
const answers = (entryId: string, right: number, wrong: number, activity: Activity = 'recall') =>
  [...Array(wrong).fill(false), ...Array(right).fill(true)].map((correct: boolean) => answer(entryId, correct, activity))
const pool = ['a', 'b', 'c', 'd', 'e'].map((id) => testEntry(id))
const ids = (entries: readonly { id: string }[]) => entries.map((entry) => entry.id)

describe('counts per activity', () => {
  test('add up an activity’s answer modes and directions, and keep activities apart', () => {
    const progress = progressOf([
      answer('a', true, 'forms', 'multiple-choice'), answer('a', false, 'forms', 'loose-answer'), answer('a', true, 'forms', 'strict-answer'),
      answer('a', false), answer('a', false, 'recall', 'multiple-choice'),
    ])
    expect(activityCounts(progress.forms.a, 'forms')).toEqual({ answered: 3, correct: 2 })
    expect(activityCounts(progress.forms.a, 'recall')).toEqual({ answered: 2, correct: 0 })
    expect(activityCounts(progress.forms.a, 'articles')).toEqual({ answered: 0, correct: 0 })
    expect(activityCounts(undefined, 'recall')).toEqual({ answered: 0, correct: 0 })
  })
})

describe('Weak words', () => {
  test('the ranking allows for few answers: one miss in one answer comes after one right in ten', () => {
    expect(weakScore({ answered: 1, correct: 0 })).toBeCloseTo(1 / 3)
    expect(weakScore({ answered: 10, correct: 1 })).toBeCloseTo(2 / 12)
    const progress = progressOf([...answers('a', 0, 1), ...answers('b', 1, 9), ...answers('c', 3, 1)])
    expect(ids(weakForms(pool, progress, 'recall', {}))).toEqual(['b', 'a', 'c'])
  })

  test('only forms missed at least once, and only in the chosen activity', () => {
    const progress = progressOf([...answers('a', 5, 0), ...answers('b', 0, 2, 'forms'), ...answers('c', 1, 1)])
    expect(ids(weakForms(pool, progress, 'recall', {}))).toEqual(['c'])
    expect(ids(weakForms(pool, progress, 'forms', {}))).toEqual(['b'])
    expect(weakForms(pool, progress, 'articles', {})).toEqual([])
  })

  test('only forms of the pool: forms outside the Study choices are left out', () => {
    const progress = progressOf([...answers('a', 0, 1), ...answers('z', 0, 3)])
    expect(ids(weakForms(pool, progress, 'recall', {}))).toEqual(['a'])
  })

  test('ties go to the form due soonest, then to the order of the pool', () => {
    // Both missed once, on different days: the one missed first is due first.
    const progress = progressOf([answer('b', false, 'recall', 'loose-answer', 5), answer('a', false, 'recall', 'loose-answer', 7), answer('c', false, 'recall', 'loose-answer', 7)])
    expect(ids(weakForms(pool, progress, 'recall', {}))).toEqual(['b', 'a', 'c'])
  })

  test('forms set aside in the activity are left out, in that activity only', () => {
    const progress = progressOf([...answers('a', 0, 1), ...answers('a', 0, 1, 'forms'), ...answers('b', 0, 1)])
    const aside = withSetAside({}, 'recall', 'a', true)
    expect(ids(weakForms(pool, progress, 'recall', aside))).toEqual(['b'])
    expect(ids(weakForms(pool, progress, 'forms', aside))).toEqual(['a'])
  })
})

describe('Problem words', () => {
  test('need at least 6 misses and fewer than half right', () => {
    expect(isProblem({ answered: 6, correct: 0 })).toBe(true)
    expect(isProblem({ answered: 5, correct: 0 })).toBe(false)
    expect(isProblem({ answered: 11, correct: 5 })).toBe(true)
    // Exactly half right is not fewer than half.
    expect(isProblem({ answered: 12, correct: 6 })).toBe(false)
    expect(isProblem({ answered: 13, correct: 6 })).toBe(true)
  })

  test('are listed by activity, worst first; set-aside forms are listed apart, whatever their counts', () => {
    const progress = progressOf([...answers('a', 4, 7, 'forms'), ...answers('b', 1, 7, 'forms'), ...answers('c', 0, 6), ...answers('d', 0, 6, 'forms'), ...answers('a', 9, 1)])
    const byId = new Map(pool.map((entry) => [entry.id, entry]))
    const aside = withSetAside(withSetAside({}, 'forms', 'd', true), 'articles', 'e', true)
    const { problems, setAside } = problemWords(progress, byId, aside, ['recall', 'articles', 'forms'])
    expect(problems.map(({ activity, forms }) => [activity, ids(forms.map((form) => form.entry))])).toEqual([['recall', ['c']], ['forms', ['b', 'a']]])
    expect(problems[1].forms[1]).toMatchObject({ activity: 'forms', answered: 11, correct: 4 })
    expect(setAside.map(({ activity, forms }) => [activity, ids(forms.map((form) => form.entry)), forms[0].answered])).toEqual([['articles', ['e'], 0], ['forms', ['d'], 6]])
  })

  test('forms no longer in the vocabulary are left out', () => {
    const progress = progressOf(answers('gone', 0, 8))
    expect(problemWords(progress, new Map(), withSetAside({}, 'recall', 'gone', true), ['recall'])).toEqual({ problems: [], setAside: [] })
  })
})

describe('the set-aside list', () => {
  test('a form is set aside in one activity, and put back', () => {
    const aside = withSetAside(withSetAside({}, 'forms', 'a', true), 'forms', 'a', true)
    expect(aside).toEqual({ forms: ['a'] })
    expect(ids(queueable(pool, aside, 'forms'))).toEqual(['b', 'c', 'd', 'e'])
    expect(queueable(pool, aside, 'recall')).toBe(pool)
    expect(withSetAside(aside, 'forms', 'a', false)).toEqual({})
  })

  test('forms removed from the vocabulary leave the list', () => {
    expect(retainSetAside({ forms: ['a', 'gone'], recall: ['gone'] }, new Set(['a']))).toEqual({ forms: ['a'] })
  })

  test('a stored list is checked', () => {
    expect(isSetAside({ forms: ['a'] })).toBe(true)
    expect(isSetAside({ nonsense: ['a'] })).toBe(false)
    expect(isSetAside({ forms: ['a', 'a'] })).toBe(false)
    expect(isSetAside(['a'])).toBe(false)
  })
})
